/** Fires once per JS runtime — first audible practice output (Jam, Listen, or onboarding reference). */

import { createLogger } from '@/src/utils/logger'

const log = createLogger('[first_audio_play]')

let fired = false

export type FirstAudioPlaySource =
  | 'demo_listen'
  | 'session_listen'
  | 'jam_classic'
  | 'jam_ai'
  | 'onboarding_reference'

export function logFirstAudioPlay(payload: { source: FirstAudioPlaySource; job_id?: string | null }): void {
  if (fired) return
  fired = true
  const detail = `${payload.source}${payload.job_id ? ` job_id=${payload.job_id}` : ''}`
  const line = `[first_audio_play] ${detail}`
  log.info(detail)
  try {
    ;(globalThis as { __HARMONIQ_FIRST_AUDIO__?: string }).__HARMONIQ_FIRST_AUDIO__ = line
  } catch {
    /* ignore */
  }
}
