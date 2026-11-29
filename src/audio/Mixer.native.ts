import { createAudioPlayer, type AudioPlayer } from 'expo-audio'

import { createLogger } from '@/src/utils/logger'
import { globalAudioManager } from './GlobalAudioManager'
import type { StemDefinition, StemMixer } from './mixerTypes'
import { assertStemDefinitions } from './mixerTypes'

const LOG = '[StemMixer.native]'
const log = createLogger(LOG)
const LOAD_TIMEOUT_MS = 5000
const LOAD_POLL_MS = 25

function clampGain(g: number): number {
  if (Number.isNaN(g)) {
    throw new Error(`${LOG} gain is NaN`)
  }
  return Math.min(1, Math.max(0, g))
}

function clampRate(r: number): number {
  if (Number.isNaN(r)) return 1
  /** Keep the listen step conservative for both platform players. */
  return Math.min(2, Math.max(0.25, r))
}

async function waitForPlayerLoaded(player: AudioPlayer, label: string): Promise<void> {
  const deadline = Date.now() + LOAD_TIMEOUT_MS
  while (!player.isLoaded) {
    if (Date.now() > deadline) {
      throw new Error(`${LOG} ${label} failed to load within ${LOAD_TIMEOUT_MS}ms`)
    }
    await new Promise((resolve) => setTimeout(resolve, LOAD_POLL_MS))
  }
}

class ExpoParallelStemMixer implements StemMixer {
  private stems = new Map<string, { player: AudioPlayer; gain: number }>()
  private durationSec = 0
  private playbackRate = 1
  /** Best-effort sync sample for `getPositionSecondsNow` (extrapolated between polls). */
  private lastSampleSec = 0
  private lastSampleWallMs = 0
  private sampleIsPlaying = false
  private sampleInterval: ReturnType<typeof setInterval> | null = null
  private mixerInstanceId = `stem-mixer-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`

  async load(stems: StemDefinition[]): Promise<void> {
    assertStemDefinitions(stems)
    if (this.stems.size > 0) {
      throw new Error(`${LOG} already loaded — call unload() first`)
    }
    if (stems.length === 0) {
      throw new Error(`${LOG} load() requires at least one stem`)
    }

    await globalAudioManager.resetToPlaybackMode()

    log.info(`loading ${stems.length} stem(s):`, stems.map((s) => s.id).join(', '))

    const created: { id: string; player: AudioPlayer }[] = []

    try {
      for (const def of stems) {
        const source = def.uri != null ? { uri: def.uri } : (def.source as number)
        const player = createAudioPlayer(source)
        player.loop = true
        player.volume = 1
        await waitForPlayerLoaded(player, def.id)
        created.push({ id: def.id, player })
        this.stems.set(def.id, { player, gain: 1 })
      }

      let maxDur = 0
      for (const { player } of created) {
        if (player.duration > 0) {
          maxDur = Math.max(maxDur, player.duration)
        }
      }
      this.durationSec = maxDur
      this.playbackRate = 1
      this.lastSampleSec = 0
      this.lastSampleWallMs = performance.now()
      this.sampleIsPlaying = false

      // Register mixer with GlobalAudioManager
      globalAudioManager.registerInstance(
        this.mixerInstanceId,
        'expo-sound',
        this,
        async () => {
          await this.unload()
        },
      )

      log.info(`load OK duration≈${this.durationSec.toFixed(2)}s`)
    } catch (e) {
      log.error(`load failed, unloading partial`, e)
      for (const { player } of created) {
        player.remove()
      }
      this.stems.clear()
      throw e
    }
  }

  private stopSampleLoop(): void {
    if (this.sampleInterval) {
      clearInterval(this.sampleInterval)
      this.sampleInterval = null
    }
  }

  private startSampleLoop(): void {
    this.stopSampleLoop()
    this.sampleInterval = setInterval(() => {
      void this.refreshSampleFromNative()
    }, 80)
  }

  private applySample(sec: number, playing: boolean): void {
    this.lastSampleSec = sec
    this.lastSampleWallMs = performance.now()
    this.sampleIsPlaying = playing
  }

  private async refreshSampleFromNative(): Promise<void> {
    const first = [...this.stems.values()][0]
    if (!first) return
    try {
      if (!first.player.isLoaded) return
      this.applySample(first.player.currentTime, first.player.playing === true)
    } catch {
      /* ignore */
    }
  }

  async play(): Promise<void> {
    if (this.stems.size === 0) {
      throw new Error(`${LOG} play() called before load()`)
    }
    log.info(`play`)
    for (const { player, gain } of this.stems.values()) {
      player.volume = gain
      player.shouldCorrectPitch = true
      player.playbackRate = this.playbackRate
      player.play()
    }
    await this.refreshSampleFromNative()
    this.startSampleLoop()
  }

  async pause(): Promise<void> {
    if (this.stems.size === 0) {
      throw new Error(`${LOG} pause() called before load()`)
    }
    log.info(`pause`)
    this.stopSampleLoop()
    for (const { player } of this.stems.values()) {
      player.pause()
    }
    await this.refreshSampleFromNative()
  }

  async seek(positionSeconds: number): Promise<void> {
    if (this.stems.size === 0) return
    const d = this.durationSec || 0
    const wrapped = d > 0 ? ((positionSeconds % d) + d) % d : Math.max(0, positionSeconds)
    await Promise.all(
      [...this.stems.values()].map(({ player }) => player.seekTo(wrapped)),
    )
    this.applySample(wrapped, false)
  }

  async setPlaybackRate(rate: number): Promise<void> {
    this.playbackRate = clampRate(rate)
    for (const { player } of this.stems.values()) {
      player.shouldCorrectPitch = true
      player.playbackRate = this.playbackRate
    }
    void this.refreshSampleFromNative()
  }

  getPositionSecondsNow(): number {
    if (this.stems.size === 0) return 0
    const d = this.durationSec || 1
    let pos: number
    if (this.sampleIsPlaying) {
      const dt = (performance.now() - this.lastSampleWallMs) / 1000
      pos = this.lastSampleSec + dt * this.playbackRate
    } else {
      pos = this.lastSampleSec
    }
    return ((pos % d) + d) % d
  }

  async getPositionSeconds(): Promise<number> {
    const first = [...this.stems.values()][0]
    if (!first || !first.player.isLoaded) return 0
    const p = first.player.currentTime
    this.applySample(p, first.player.playing === true)
    return p
  }

  getDurationSeconds(): number {
    return this.durationSec
  }

  async setStemGain(stemId: string, linearGain: number): Promise<void> {
    const entry = this.stems.get(stemId)
    if (!entry) {
      throw new Error(`${LOG} unknown stem id: ${stemId}`)
    }
    const g = clampGain(linearGain)
    entry.gain = g
    log.info(`setStemGain ${stemId} -> ${g}`)
    entry.player.volume = g
  }

  async unload(): Promise<void> {
    this.stopSampleLoop()
    if (this.stems.size === 0) {
      log.info(`unload (no-op, empty)`)
      return
    }
    log.info(`unload ${this.stems.size} player(s)`)
    for (const { player } of this.stems.values()) {
      try {
        player.remove()
      } catch (err) {
        log.error(`player.remove() error`, err)
      }
    }
    this.stems.clear()
    this.durationSec = 0
    this.lastSampleSec = 0
    this.sampleIsPlaying = false

    // Unregister from GlobalAudioManager
    void globalAudioManager.unregisterInstance(this.mixerInstanceId)
  }
}

export function createStemMixer(): StemMixer {
  return new ExpoParallelStemMixer()
}
