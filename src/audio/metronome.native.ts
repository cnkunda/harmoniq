import { createAudioPlayer, type AudioPlayer } from 'expo-audio'

import type { BeatMetronome, BeatMetronomeParams } from './beatMetronome.types'
import { globalAudioManager } from './GlobalAudioManager'
import { beatPeriodSeconds, collectClickTimesInRange, type MetronomeSubdivision } from './metronomeShared'

/**
 * Native metronome: 25ms poll + short hi/lo WAV samples.
 *
 * Jitter: Expo player start + JS timer variance typically lands within ~20–80ms of the
 * ideal grid (device-dependent). Acceptable for v1 per PRIORITIES §50; web uses
 * sample-accurate scheduling instead.
 */
const POLL_MS = 25
const NATIVE_WINDOW_BEFORE = 0.055
const NATIVE_WINDOW_AFTER = 0.08

let hiPlayer: AudioPlayer | null = null
let loPlayer: AudioPlayer | null = null
let metronomeInstanceId = `metronome-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`

async function ensureSounds(): Promise<{ hi: AudioPlayer; lo: AudioPlayer }> {
  if (hiPlayer && loPlayer) return { hi: hiPlayer, lo: loPlayer }
  await globalAudioManager.resetToPlaybackMode()
  hiPlayer = createAudioPlayer(require('../../assets/audio/click-hi.wav'))
  loPlayer = createAudioPlayer(require('../../assets/audio/click-lo.wav'))
  hiPlayer.volume = 0.92
  loPlayer.volume = 0.72

  // Register metronome sounds with GlobalAudioManager
  globalAudioManager.registerInstance(
    metronomeInstanceId,
    'expo-sound',
    { hi: hiPlayer, lo: loPlayer },
    async () => {
      hiPlayer?.remove()
      loPlayer?.remove()
      hiPlayer = null
      loPlayer = null
    },
  )

  return { hi: hiPlayer, lo: loPlayer }
}

export function createNativeBeatMetronome(): BeatMetronome {
  let interval: ReturnType<typeof setInterval> | null = null
  let params: BeatMetronomeParams | null = null
  const firedSongMs = new Set<number>()
  let lastPos = -1

  const tick = () => {
    void (async () => {
      if (!params || !params.isPlaying()) return
      const posRaw = params.getSongPositionSecondsNow?.() ?? params.getSongPositionSeconds()
      const alignOff = params.beatAlignOffsetSec ?? 0
      const pos = posRaw - alignOff
      if (lastPos >= 0 && Math.abs(pos - lastPos) > 0.35) {
        firedSongMs.clear()
      }
      lastPos = pos

      const grid = params.beatGrid ?? []
      const rate = Math.max(0.05, params.getPlaybackRate())
      const tempo = params.tempoBpm > 0 ? params.tempoBpm : 120
      const subdiv = (params.subdivision ?? 1) as MetronomeSubdivision
      const stretch = Math.max(1, Math.sqrt(1 / Math.min(rate, 1)))
      const quarterPeriod = beatPeriodSeconds(grid, tempo)
      const minAfter = quarterPeriod / Math.max(1, subdiv)
      const from = pos - NATIVE_WINDOW_BEFORE * stretch
      const to = pos + Math.max(NATIVE_WINDOW_AFTER * stretch, minAfter)
      const clicks = collectClickTimesInRange(grid, tempo, from, to, subdiv, {
        barTimestamps: params.barTimestamps,
      })

      let sounds: { hi: AudioPlayer; lo: AudioPlayer } | null = null
      for (const { songTime, isDownbeat } of clicks) {
        const delta = songTime - pos
        const late = 0.045 * stretch
        const early = 0.07 * stretch
        if (delta < -late || delta > early) continue
        const key = Math.round(songTime * 1000)
        if (firedSongMs.has(key)) continue
        firedSongMs.add(key)
        try {
          if (!sounds) sounds = await ensureSounds()
          const s = isDownbeat ? sounds.hi : sounds.lo
          await s.seekTo(0)
          s.play()
          params.onBeatFlash?.({ isDownbeat })
        } catch {
          /* ignore click failures */
        }
      }

      if (firedSongMs.size > 400) firedSongMs.clear()
    })()
  }

  return {
    start(p: BeatMetronomeParams) {
      params = p
      firedSongMs.clear()
      lastPos = -1
      if (interval) clearInterval(interval)
      interval = setInterval(tick, POLL_MS)
    },
    stop() {
      params = null
      if (interval) clearInterval(interval)
      interval = null
      firedSongMs.clear()
      lastPos = -1
    },
  }
}
