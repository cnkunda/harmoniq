import { createAudioPlayer, type AudioPlayer } from 'expo-audio'
import { useCallback, useEffect, useRef, useState } from 'react'

import { fetchOrientClip as requestOrientClip } from '@/src/api/orient'
import type { CoachSource } from '@/src/coach/coachSource'
import { lessonFileUrl } from '@/src/utils/lessonAudio'
import { createLogger } from '@/src/utils/logger'

const log = createLogger('[useOrientClip]')

type OrientClipState = {
  url: string | null
  annotation: string | null
  annotationSource: CoachSource
  usedPlaceholder: boolean
  placeholderReason: string | null
  isLoading: boolean
  error: string | null
  isPlaying: boolean
}

const EMPTY_STATE: OrientClipState = {
  url: null,
  annotation: null,
  annotationSource: 'template',
  usedPlaceholder: false,
  placeholderReason: null,
  isLoading: false,
  error: null,
  isPlaying: false,
}

/**
 * Module-level cache so repeated mounts on the same lesson don't re-hit the server.
 */
const cache = new Map<string, OrientClipState>()

/**
 * On-demand orient-clip hook (Commit 163 rewrite).
 *
 * Call `fetchOrientClip()` when the learner opens the `?` overlay.
 * The result is cached per `lessonId` so Study and Play share the same clip.
 */
export function useOrientClip(lessonId: string | undefined) {
  const [state, setState] = useState<OrientClipState>(() => (lessonId ? cache.get(lessonId) ?? EMPTY_STATE : EMPTY_STATE))
  const audioRef = useRef<AudioPlayer | null>(null)

  const fetchOrientClip = useCallback(async () => {
    if (!lessonId) return
    const cached = cache.get(lessonId)
    if (cached && !cached.error) {
      setState(cached)
      return
    }

    setState((prev) => ({ ...prev, isLoading: true, error: null }))

    try {
      const result = await requestOrientClip({ job_id: lessonId })
      const url = result.wav_path ? lessonFileUrl(result.wav_path) : null

      const next: OrientClipState = {
        url,
        annotation: result.annotation ?? null,
        annotationSource: result.annotation_source ?? 'template',
        usedPlaceholder: result.used_placeholder ?? false,
        placeholderReason: result.placeholder_reason ?? null,
        isLoading: false,
        error: null,
        isPlaying: false,
      }
      cache.set(lessonId, next)
      setState(next)
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Failed to load orient clip'
      log.error(message)
      setState((prev) => ({ ...prev, isLoading: false, error: message }))
    }
  }, [lessonId])

  const togglePlayback = useCallback(async () => {
    if (!state.url) return
    try {
      if (audioRef.current) {
        const player = audioRef.current
        if (player.isLoaded && player.playing) {
          player.pause()
          setState((prev) => ({ ...prev, isPlaying: false }))
          return
        }
        player.play()
        setState((prev) => ({ ...prev, isPlaying: true }))
        return
      }
      const player = createAudioPlayer({ uri: state.url })
      audioRef.current = player
      setState((prev) => ({ ...prev, isPlaying: true }))
      player.addListener('playbackStatusUpdate', (status) => {
        if (status.isLoaded && status.didJustFinish) {
          setState((prev) => ({ ...prev, isPlaying: false }))
        }
      })
      player.play()
    } catch (e) {
      log.error('playback error', e)
      setState((prev) => ({ ...prev, isPlaying: false, error: 'Could not play orient clip' }))
    }
  }, [state.url])

  const stopPlayback = useCallback(async () => {
    if (audioRef.current) {
      try {
        audioRef.current.pause()
        audioRef.current.remove()
      } catch (e) {
        log.warn('stop failed', e)
      }
      audioRef.current = null
    }
    setState((prev) => ({ ...prev, isPlaying: false }))
  }, [])

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.remove()
        audioRef.current = null
      }
    }
  }, [])

  return { ...state, fetchOrientClip, togglePlayback, stopPlayback }
}
