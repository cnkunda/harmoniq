import { createAudioPlayer, type AudioPlayer } from 'expo-audio'
import { useEffect, useRef } from 'react'
import { Platform } from 'react-native'

import { GHOST_MIX_LINEAR } from '@/src/audio/ghostConstants'
import { globalAudioManager } from './GlobalAudioManager'
import { createLogger } from '@/src/utils/logger'

const log = createLogger('[ghost]')

/**
 * Native: parallel ghost clip synced to stem mixer transport.
 * Web: no-op — ghost is mixed as a padded stem inside `StemMixer.web`.
 */
export function useGhostStemSidecar(opts: {
  ghostFileUri: string | null
  anchorSec: number
  ghostAudible: boolean
  mixerPlaying: boolean
  getMixerPositionSec: () => number
  masterDurationSec: number
  playbackRate: number
  mixerReady: boolean
}): void {
  const playerRef = useRef<AudioPlayer | null>(null)
  const ghostInstanceId = useRef<string | null>(null)

  useEffect(() => {
    if (Platform.OS === 'web') return

    let cancelled = false

    const uri = opts.ghostFileUri
    if (!uri || !opts.mixerReady) {
      playerRef.current?.remove()
      playerRef.current = null
      return
    }

    const boot = async () => {
      try {
        await globalAudioManager.resetToPlaybackMode()
        const player = createAudioPlayer({ uri })
        player.loop = false
        player.volume = GHOST_MIX_LINEAR
        if (cancelled) {
          player.remove()
          return
        }
        playerRef.current = player

        // Register ghost sound with GlobalAudioManager
        const instanceId = `ghost-stem-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
        ghostInstanceId.current = instanceId
        globalAudioManager.registerInstance(
          instanceId,
          'expo-sound',
          player,
          async () => {
            player.remove()
          },
        )
      } catch (e) {
        log.warn('native sidecar load failed', e)
      }
    }

    void boot()

    return () => {
      cancelled = true
      playerRef.current?.remove()
      playerRef.current = null

      // Unregister from GlobalAudioManager
      if (ghostInstanceId.current) {
        void globalAudioManager.unregisterInstance(ghostInstanceId.current)
        ghostInstanceId.current = null
      }
    }
  }, [opts.ghostFileUri, opts.mixerReady])

  useEffect(() => {
    if (Platform.OS === 'web') return

    const uri = opts.ghostFileUri
    if (!uri || !opts.mixerReady) return

    const tick = async () => {
      const s = playerRef.current
      if (!s) return
      try {
        if (!s.isLoaded) return
        const durSec = s.duration
        const d = opts.masterDurationSec > 0 ? opts.masterDurationSec : durSec
        const songPos = ((opts.getMixerPositionSec() % d) + d) % d
        const rel = songPos - opts.anchorSec
        if (!opts.ghostAudible || !opts.mixerPlaying || rel < 0 || rel >= durSec) {
          s.volume = 0
          s.pause()
          return
        }
        s.volume = GHOST_MIX_LINEAR
        s.shouldCorrectPitch = true
        s.playbackRate = opts.playbackRate
        await s.seekTo(Math.min(rel, Math.max(0, durSec - 0.001)))
        s.play()
      } catch (e) {
        log.warn('native sidecar tick failed', e)
      }
    }

    const id = setInterval(() => {
      void tick()
    }, 90)
    return () => clearInterval(id)
  }, [
    opts.anchorSec,
    opts.ghostAudible,
    opts.getMixerPositionSec,
    opts.masterDurationSec,
    opts.mixerPlaying,
    opts.playbackRate,
    opts.ghostFileUri,
    opts.mixerReady,
  ])
}
