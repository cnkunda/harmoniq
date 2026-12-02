import { openAnalyzeSse, parsePartialResult } from '@/src/api/analyzeSse'
import { API_BASE_URL } from '@/src/config'
import { getAppPref } from '@/src/db/client'
import { PREF_EXPERIENCE_LEVEL, PREF_STYLE_FOCUS } from '@/src/db/schema'
import type { SkillNodeRow } from '@/src/db/types'
import { parseTechniqueRollJson, rollingSessionsWeak } from '@/src/session/skillMutator'
import type { StemKey } from '@/src/constants/stems'
import { buildStemsExportUrl } from '@/src/utils/stemExport'
import { createLogger } from '@/src/utils/logger'
import type {
  AnalyzeJob,
  CoachHydrationStatusPayload,
  CurriculumSuggestResponse,
  CurriculumSuggestion,
  FeedbackExportResponse,
  FeedbackExportSplit,
  FeedbackRecord,
  FeedbackSubmission,
  JamResult,
  LearningContextPayload,
  LessonJSON,
  PlanAdaptResponsePayload,
  PlanSlotPerformancePayload,
  PlayerProfilePayload,
  PracticePlanPayload,
  QuizAnswersPayload,
  ScoreResult,
  SpotifyAvailableGenreSeeds,
  SpotifyPlaybackStatePayload,
  SpotifyPlaylistDetail,
  SpotifyPlaylistItems,
  SpotifyPlaylistList,
  SpotifyRecommendationsResult,
  SpotifySearchResult,
  SpotifyTasteProfile,
  TasteProfilePayload,
} from '@/src/types'

const log = createLogger('[analyze]')

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** From `JobStatus.error_code` on failed analyze polls when present. */
    public readonly errorCode?: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/** FastAPI `{ "detail": "..." | [...] }` → single-line message for banners. */
export function parseFastApiDetail(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return 'Request failed'
  try {
    const j = JSON.parse(trimmed) as { detail?: unknown }
    const d = j.detail
    if (typeof d === 'string') return d
    if (Array.isArray(d)) {
      return d
        .map((item) => {
          if (typeof item === 'string') return item
          if (item && typeof item === 'object' && 'msg' in item) {
            return String((item as { msg?: unknown }).msg ?? JSON.stringify(item))
          }
          return JSON.stringify(item)
        })
        .join('; ')
    }
  } catch {
    // not JSON
  }
  return trimmed
}

export type ExportFormat = 'midi' | 'musicxml' | 'pdf' | 'png'

/** POST /export/musicxml-from-json — MusicXML from Harmoniq JSON artifacts (Commit 80). */
export async function exportMusicXmlFromJson(payload: {
  beat_grid: unknown
  chord_timeline: unknown
  solo_notes: unknown
  title?: string | null
  artist?: string | null
  confidence_band?: 'low' | 'medium' | 'high' | null
}): Promise<string> {
  const body: Record<string, unknown> = {
    beat_grid: payload.beat_grid,
    chord_timeline: payload.chord_timeline,
    solo_notes: payload.solo_notes,
  }
  if (typeof payload.title === 'string' && payload.title.trim()) body.title = payload.title.trim()
  if (typeof payload.artist === 'string' && payload.artist.trim()) body.artist = payload.artist.trim()
  if (payload.confidence_band) body.confidence_band = payload.confidence_band

  const res = await fetch(`${API_BASE_URL}/export/musicxml-from-json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new ApiError(res.status, parseFastApiDetail(text))
  }
  const text = await res.text()
  return text
}

/** POST /export — returns blob + headers for filenames and MIME. */
export async function submitExportJob(payload: {
  gp5_base64: string
  format: ExportFormat
  title?: string | null
  confidence_band?: 'low' | 'medium' | 'high' | null
}): Promise<{ blob: Blob; mimeType: string; contentDisposition: string | null }> {
  const body: Record<string, unknown> = {
    gp5_base64: payload.gp5_base64,
    format: payload.format,
  }
  const t = typeof payload.title === 'string' ? payload.title.trim() : ''
  if (t) body.title = t
  if (payload.confidence_band) body.confidence_band = payload.confidence_band

  const res = await fetch(`${API_BASE_URL}/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new ApiError(res.status, parseFastApiDetail(text))
  }
  const blob = await res.blob()
  return {
    blob,
    mimeType: res.headers.get('Content-Type') ?? 'application/octet-stream',
    contentDisposition: res.headers.get('Content-Disposition'),
  }
}

/** GET /jobs/{job_id}/stems URL for native downloads. */
export function stemsExportUrl(jobId: string, stem?: StemKey | null): string {
  return buildStemsExportUrl(API_BASE_URL, jobId, stem)
}

/** GET /jobs/{job_id}/stems — ZIP of all stems, or one WAV when `stem` is set. */
export async function fetchStemExport(
  jobId: string,
  stem?: StemKey | null,
): Promise<{ blob: Blob; mimeType: string; contentDisposition: string | null }> {
  const res = await fetch(stemsExportUrl(jobId, stem))
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new ApiError(res.status, parseFastApiDetail(text))
  }
  const blob = await res.blob()
  return {
    blob,
    mimeType: res.headers.get('Content-Type') ?? (stem ? 'audio/wav' : 'application/zip'),
    contentDisposition: res.headers.get('Content-Disposition'),
  }
}

/**
 * SSE → WebSocket → polling job status listener (Commit 151).
 *
 * Tries the SSE stream (`GET /analyze/{id}/stream`) first, then WebSocket, and
 * falls back to HTTP polling transparently — each transport failing moves the
 * chain forward exactly once. Every transport delivers the same `AnalyzeJob`
 * shape to `onStatus`, so consumers are transport-agnostic.
 */
export function connectAnalyzeWebSocket(
  jobId: string,
  onStatus: (job: import('@/src/types').AnalyzeJob) => void,
): { promise: Promise<import('@/src/types').LessonJSON>; cancel: () => void } {
  let settled = false
  let rejectRef: ((reason?: unknown) => void) | null = null
  let activeCancelRef: (() => void) | null = null

  const promise = new Promise<import('@/src/types').LessonJSON>((resolve, reject) => {
    rejectRef = reject
    const hooks: TerminalHooks = {
      resolve,
      reject,
      onSettled: () => {
        settled = true
        activeCancelRef?.()
      },
    }

    // Chain positions: 0 = SSE, 1 = WebSocket, 2 = polling. A WebSocket
    // failure fires onerror + onclose + connect-timeout — advanceTo keeps
    // that from starting three polling loops (duplicate status requests).
    let chainPos = 0
    const advanceTo = (pos: number, next: () => void): void => {
      if (settled || chainPos >= pos) return
      chainPos = pos
      next()
    }

    const startPollingFallback = (): void =>
      advanceTo(2, () => {
        const link = startAnalyzePolling(jobId, onStatus, 3000, undefined, hooks)
        activeCancelRef = link.cancel
      })

    const startWebSocket = (): void =>
      advanceTo(1, () => {
        const apiBase = API_BASE_URL.replace(/^http/, 'ws')
        try {
          const wsUrl = `${apiBase}/ws/analyze/${encodeURIComponent(jobId)}`
          const ws = new WebSocket(wsUrl)
          activeCancelRef = () => ws.close()

          // If we don't connect within 3 seconds, fall back to polling
          const connectTimeout = setTimeout(() => {
            if (!settled && ws.readyState !== WebSocket.OPEN) {
              ws.close()
              startPollingFallback()
            }
          }, 3000)

          ws.onopen = () => {
            clearTimeout(connectTimeout)
          }

          ws.onmessage = (event) => {
            if (settled) return
            try {
              const msg = JSON.parse(event.data) as Record<string, unknown>

              if (msg.type === 'status' || msg.type === 'progress') {
                // Map WS message shape to AnalyzeJob
                const job: import('@/src/types').AnalyzeJob = {
                  status: (msg.status as import('@/src/types').AnalyzeJobStatus) ?? 'processing',
                  progress: typeof msg.progress === 'number' ? msg.progress : null,
                  stage_label: typeof msg.stage_label === 'string' ? msg.stage_label : null,
                  analysis_stage: typeof msg.analysis_stage === 'string' ? msg.analysis_stage : null,
                  partial_result: parsePartialResult(msg.partial_result),
                  result: null,
                  error: null,
                  error_code: null,
                  processing_started_at: null,
                }
                onStatus(job)
              } else if (msg.type === 'complete') {
                hooks.onSettled()
                const result = msg.result as Record<string, unknown> | undefined
                if (result) {
                  resolve(result as unknown as import('@/src/types').LessonJSON)
                } else {
                  reject(new ApiError(500, 'Analysis complete but no result'))
                }
              } else if (msg.type === 'failed') {
                hooks.onSettled()
                reject(
                  new ApiError(
                    500,
                    (msg.error as string) ?? 'Analysis failed',
                    msg.error_code as string | undefined,
                  ),
                )
              }
            } catch {
              // Ignore malformed messages
            }
          }

          ws.onerror = () => {
            clearTimeout(connectTimeout)
            startPollingFallback()
          }

          ws.onclose = () => {
            clearTimeout(connectTimeout)
            startPollingFallback()
          }
        } catch (e) {
          log.debug('WebSocket open failed:', e instanceof Error ? e.message : String(e))
          startPollingFallback()
        }
      })

    const cancelSse = startAnalyzeSse(
      jobId,
      onStatus,
      undefined,
      hooks,
      (err: unknown) => {
        if (settled) return
        log.debug('SSE unavailable, falling back to WebSocket:', err instanceof Error ? err.message : String(err))
        startWebSocket()
      },
    )
    if (cancelSse == null) startWebSocket()
    else activeCancelRef = cancelSse
  })

  return {
    promise,
    cancel: () => {
      if (settled) return
      settled = true
      activeCancelRef?.()
      rejectRef?.(new AnalyzePollCancelledError())
    },
  }
}

export class AnalyzePollCancelledError extends Error {
  constructor() {
    super('Analyze polling was cancelled')
    this.name = 'AnalyzePollCancelledError'
  }
}

/** Default timeout for JSON GET/POST (status polls, small payloads). */
const DEFAULT_REQUEST_TIMEOUT_MS = 45_000
/** Large multipart uploads to POST /analyze need a longer window than polling. */
const ANALYZE_UPLOAD_TIMEOUT_MS = 120_000

async function request<T>(path: string, init?: RequestInit, timeoutMs: number = DEFAULT_REQUEST_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      signal: controller.signal,
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new ApiError(res.status, parseFastApiDetail(body) || body || res.statusText)
    }
    return res.json() as Promise<T>
  } catch (e) {
    if (e instanceof ApiError) throw e
    const name = e instanceof Error ? e.name : ''
    const msg = e instanceof Error ? e.message : String(e)
    if (name === 'AbortError' || msg.toLowerCase().includes('aborted')) {
      throw new ApiError(408, 'Request timed out. Check your connection and try again.')
    }
    throw e
  } finally {
    clearTimeout(timeoutId)
  }
}

/** True when a status poll failed for a likely-transient reason — retry with backoff instead of failing the whole job. */
export function isRecoverableAnalyzePollError(e: unknown): boolean {
  if (e instanceof TypeError) return true
  if (e instanceof ApiError) {
    if (e.status === 408 || e.status === 429) return true
    if (e.status === 502 || e.status === 503 || e.status === 504) return true
    return false
  }
  if (e instanceof Error) {
    const m = e.message.toLowerCase()
    return m.includes('network') || m.includes('fetch') || m.includes('failed to load')
  }
  return false
}

/** Wall-clock cap for Add Song analyze polling — matches `mapAnalyzeFlowError` timeout branch. */
export const ANALYZE_MAX_PROCESSING_WALL_MS = 5 * 60 * 1000

export type PollAnalyzeOptions = {
  /** Called before scheduling a backoff retry after a transient poll failure. */
  onRecoverablePollError?: (info: { attempt: number; delayMs: number }) => void
  /** Client clock when the user started this analyze run (e.g. `Date.now()` at submit). */
  wallClockStartedAtMs?: number
  /** Notify if still `processing` after this many ms since `wallClockStartedAtMs`. Polling continues. */
  maxProcessingWallMs?: number
  /** Called once when maxProcessingWallMs is exceeded. Polling continues until completion. */
  onLongRunning?: () => void
}

const MAX_POLL_NETWORK_RETRIES = 12

function pollBackoffDelayMs(attempt: number): number {
  return Math.min(28_000, Math.round(600 * 1.65 ** Math.max(0, attempt - 1)))
}

const WEAK_AREA_BY_NODE_ID: Record<string, string> = {
  bend_accuracy: 'bending',
  pitch_accuracy: 'pitch',
  phrasing: 'phrasing',
  timing: 'timing',
  vibrato_control: 'vibrato',
}

/** Parse persisted `TasteProfile` JSON from `user_prefs` (commit 68). */
export function parseTasteProfileJson(raw: string | null): TasteProfilePayload | null {
  if (!raw || !raw.trim()) return null
  try {
    const o = JSON.parse(raw) as unknown
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null
    const rec = o as Record<string, unknown>
    const style_label = typeof rec.style_label === 'string' ? rec.style_label.trim() : ''
    const technique_affinity = Array.isArray(rec.technique_affinity)
      ? rec.technique_affinity.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : []
    const bpm = rec.bpm_comfort_range
    let bpm_comfort_range: [number, number] = [80, 120]
    if (Array.isArray(bpm) && bpm.length === 2) {
      const a = Number(bpm[0])
      const b = Number(bpm[1])
      if (Number.isFinite(a) && Number.isFinite(b)) bpm_comfort_range = [Math.round(a), Math.round(b)]
    }
    const song_candidates = Array.isArray(rec.song_candidates)
      ? rec.song_candidates.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : []
    const src = rec.source
    const source: TasteProfilePayload['source'] =
      src === 'quiz' || src === 'manual' || src === 'spotify' ? src : 'spotify'
    if (!style_label) return null
    return {
      style_label,
      technique_affinity,
      bpm_comfort_range,
      song_candidates,
      source,
    }
  } catch {
    return null
  }
}

function parseExperienceLevel(raw: string | null): 'beginner' | 'intermediate' | 'advanced' | undefined {
  const v = raw?.trim().toLowerCase()
  if (v === 'beginner' || v === 'intermediate' || v === 'advanced') return v
  return undefined
}

/** Loads declared experience + Settings style focus for `PlayerProfilePayload.learning_context`. */
export async function loadLearningContextFromPrefs(): Promise<LearningContextPayload | undefined> {
  const [expRaw, styleRaw] = await Promise.all([
    getAppPref(PREF_EXPERIENCE_LEVEL),
    getAppPref(PREF_STYLE_FOCUS),
  ])
  const experience_level = parseExperienceLevel(expRaw)
  const solo_focus_notes = styleRaw?.trim() ? styleRaw.trim() : undefined
  if (experience_level == null && solo_focus_notes == null) return undefined
  const out: LearningContextPayload = {}
  if (experience_level != null) out.experience_level = experience_level
  if (solo_focus_notes != null) out.solo_focus_notes = solo_focus_notes
  return out
}

/**
 * Build optional player profile for analyze from persisted skill rows (commit 48).
 * After commit 63 session mutations, reload skill nodes (e.g. `loadFromDb`) before calling so
 * `weak_areas` reflects technique EMA and rolling three-session weak detection.
 */
export function buildPlayerProfileFromSkillNodes(
  nodes?: SkillNodeRow[] | null,
  tasteProfile?: TasteProfilePayload | null,
  learningContext?: LearningContextPayload | null,
): PlayerProfilePayload | undefined {
  const safeNodes = Array.isArray(nodes) ? nodes : []
  let base: PlayerProfilePayload | undefined
  if (safeNodes.length > 0) {
    const weakThreshold = 0.45
    const weakIds = new Set<string>()
    for (const n of safeNodes) {
      const byScore = Number.isFinite(n.score) && n.score < weakThreshold
      const roll = parseTechniqueRollJson(n.technique_roll_json)
      const byRoll = rollingSessionsWeak(roll)
      if (byScore || byRoll) weakIds.add(WEAK_AREA_BY_NODE_ID[n.id] ?? n.id)
    }
    const weak_areas = [...weakIds].sort()
    const skill_nodes = safeNodes.map((n) => {
      const rawScore = Number(n.score)
      const score = Number.isFinite(rawScore) ? Math.max(0, Math.min(1, rawScore)) : undefined
      return {
        id: n.id,
        label: n.label,
        ...(score != null ? { score } : {}),
        sessions_count: n.sessions_count,
        last_session_date: n.last_session_date,
        easiness_factor: n.easiness_factor,
        interval_days: n.interval_days,
        next_review_date: n.next_review_date,
        sm2_repetitions: n.sm2_repetitions,
      }
    })
    base = { weak_areas, skill_nodes }
  }
  let merged: PlayerProfilePayload | undefined = tasteProfile
    ? base
      ? { ...base, taste_profile: tasteProfile }
      : { taste_profile: tasteProfile }
    : base
  if (learningContext != null && Object.keys(learningContext).length > 0) {
    merged = merged
      ? { ...merged, learning_context: learningContext }
      : { learning_context: learningContext }
  }
  return merged
}

/** YouTube or future multipart upload — `url` matches FastAPI `AnalyzeRequest`. */
export async function submitAnalyzeJob(input: {
  youtube_url?: string
  file?: Blob
  filename?: string
  player_profile?: PlayerProfilePayload
  focus_area?: 'timing' | 'vibrato' | 'dynamics' | 'phrasing' | 'bending' | 'rhythm' | 'expression'
}): Promise<string> {
  if (input.file != null) {
    const form = new FormData()
    form.append('file', input.file, input.filename ?? 'upload.mp3')
    if (input.player_profile != null) {
      form.append('player_profile', JSON.stringify(input.player_profile))
    }
    if (input.focus_area != null) {
      form.append('focus_area', input.focus_area)
    }
    const { job_id } = await request<{ job_id: string }>(
      '/analyze',
      { method: 'POST', body: form },
      ANALYZE_UPLOAD_TIMEOUT_MS,
    )
    return job_id
  }
  const url = input.youtube_url?.trim()
  if (!url) {
    throw new Error('Provide youtube_url or file')
  }
  const body: { url: string; player_profile?: PlayerProfilePayload; focus_area?: string } = { url }
  if (input.player_profile != null) {
    body.player_profile = input.player_profile
  }
  if (input.focus_area != null) {
    body.focus_area = input.focus_area
  }
  const { job_id } = await request<{ job_id: string }>('/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return job_id
}

export async function getJobStatus(jobId: string): Promise<AnalyzeJob> {
  return request<AnalyzeJob>(`/analyze/${encodeURIComponent(jobId)}`)
}

export function pollAnalyzeJob(
  jobId: string,
  onStatus: (job: AnalyzeJob) => void,
  intervalMs = 3000,
): Promise<LessonJSON> {
  return pollAnalyzeJobCancelable(jobId, onStatus, intervalMs).promise
}

/** Settlement bookkeeping shared by the polling tick and the SSE path (Commit 151). */
interface TerminalHooks {
  resolve: (lesson: LessonJSON) => void
  reject: (err: unknown) => void
  /** Called exactly once when the job reaches a terminal state — stops the active transport. */
  onSettled: () => void
}

/**
 * Resolve/reject from a terminal `AnalyzeJob`, or return false when still processing.
 * Terminal status is checked BEFORE `onStatus`, so a throw from the consumer
 * callback can't bypass the settled flag and trigger post-terminal requests (BUG-01).
 */
function applyTerminalJob(job: AnalyzeJob, hooks: TerminalHooks): boolean {
  if (job.status === 'complete') {
    hooks.onSettled()
    if (job.result) hooks.resolve(job.result)
    else hooks.reject(new ApiError(500, 'Analysis complete but no result'))
    return true
  }
  if (job.status === 'failed') {
    hooks.onSettled()
    const code = typeof job.error_code === 'string' && job.error_code.length > 0 ? job.error_code : undefined
    hooks.reject(new ApiError(500, job.error ?? 'Analysis failed', code))
    return true
  }
  return false
}

/**
 * HTTP polling transport (Commit 151: fallback branch — SSE is primary).
 *
 * Polling strategy for long-running analyze jobs:
 * - Initial interval: 3000ms (reduced server load for expensive operations)
 * - Backoff: 1.3x per poll (less aggressive than 1.5x)
 * - Max backoff: 8000ms (cap to avoid excessive delays)
 * - Max exponent: 3 (reaches max backoff faster)
 *
 * This reduces unnecessary polling for Demucs stem separation which can take
 * minutes on CPU, while still providing responsive updates for fast jobs.
 */
function startAnalyzePolling(
  jobId: string,
  onStatus: (job: AnalyzeJob) => void,
  intervalMs: number,
  options: PollAnalyzeOptions | undefined,
  hooks: TerminalHooks,
): { cancel: () => void } {
  let done = false
  let seenCompletedOrFailed = false // BUG-01 guard: never re-poll after terminal status
  let pollCount = 0
  let pollNetworkFailures = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  const stop = () => {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
  }

  const schedule = (delayMs: number) => {
    stop()
    timer = setTimeout(() => void tick(), delayMs)
  }

  const linkSettled = () => {
    done = true
    seenCompletedOrFailed = true
    stop()
    hooks.onSettled()
  }

  const tick = async () => {
    if (done || seenCompletedOrFailed) return // BUG-01: never re-poll after terminal status
    try {
      const job = await getJobStatus(jobId)
      pollNetworkFailures = 0
      pollCount += 1

      if (applyTerminalJob(job, { ...hooks, onSettled: linkSettled })) return

      onStatus(job)
      const wallStart = options?.wallClockStartedAtMs
      const maxWall = options?.maxProcessingWallMs
      if (
        wallStart != null &&
        maxWall != null &&
        maxWall > 0 &&
        job.status === 'processing' &&
        Date.now() - wallStart > maxWall
      ) {
        options?.onLongRunning?.()
      }
      const backoffMs = Math.min(8000, intervalMs * Math.pow(1.3, Math.min(pollCount - 1, 3)))
      schedule(backoffMs)
    } catch (e) {
      if (done) return
      if (
        isRecoverableAnalyzePollError(e) &&
        pollNetworkFailures < MAX_POLL_NETWORK_RETRIES
      ) {
        pollNetworkFailures += 1
        const delayMs = pollBackoffDelayMs(pollNetworkFailures)
        options?.onRecoverablePollError?.({ attempt: pollNetworkFailures, delayMs })
        schedule(delayMs)
        return
      }
      stop()
      done = true
      hooks.onSettled()
      hooks.reject(e)
    }
  }

  void tick()
  return {
    cancel: () => {
      done = true
      stop()
    },
  }
}

/**
 * SSE transport (Commit 151). Returns its cancel function, or `null` when the
 * environment has no SSE support — the caller then starts the next transport.
 */
function startAnalyzeSse(
  jobId: string,
  onStatus: (job: AnalyzeJob) => void,
  options: PollAnalyzeOptions | undefined,
  hooks: TerminalHooks,
  onUnavailable: (err: unknown) => void,
): (() => void) | null {
  let closed = false
  let wallTimer: ReturnType<typeof setTimeout> | undefined
  const stopWallTimer = () => {
    if (wallTimer !== undefined) {
      clearTimeout(wallTimer)
      wallTimer = undefined
    }
  }

  const handle = openAnalyzeSse(API_BASE_URL, jobId, {
    onJob: (job) => {
      if (closed) return
      const terminal = applyTerminalJob(job, {
        resolve: hooks.resolve,
        reject: hooks.reject,
        onSettled: () => {
          closed = true
          stopWallTimer()
          hooks.onSettled()
        },
      })
      if (terminal) return
      onStatus(job)
    },
    onUnavailable: (err) => {
      if (closed) return
      closed = true
      stopWallTimer()
      onUnavailable(err)
    },
  })
  if (handle == null) return null

  const wallStart = options?.wallClockStartedAtMs
  const maxWall = options?.maxProcessingWallMs
  if (options?.onLongRunning != null && wallStart != null && maxWall != null && maxWall > 0) {
    wallTimer = setTimeout(() => {
      if (closed) return
      options.onLongRunning?.()
    }, Math.max(0, wallStart + maxWall - Date.now()))
  }

  return () => {
    closed = true
    stopWallTimer()
    handle.close()
  }
}

/**
 * SSE → HTTP polling job status listener (Commit 151 — BUG-01 root fix).
 *
 * The SSE stream pushes status until a terminal event closes it, so no status
 * requests are made after `complete`/`failed`. When SSE is unsupported or the
 * stream dies first, the existing polling loop takes over transparently —
 * with identical `onStatus`/rejection behavior and the `seenCompletedOrFailed`
 * guard intact as the safety net.
 */
export function pollAnalyzeJobCancelable(
  jobId: string,
  onStatus: (job: AnalyzeJob) => void,
  intervalMs = 3000,
  options?: PollAnalyzeOptions,
): { promise: Promise<LessonJSON>; cancel: () => void } {
  let settled = false
  let rejectRef: ((reason?: unknown) => void) | null = null
  let activeCancelRef: (() => void) | null = null

  const promise = new Promise<LessonJSON>((resolve, reject) => {
    rejectRef = reject
    const hooks: TerminalHooks = {
      resolve,
      reject,
      onSettled: () => {
        settled = true
        activeCancelRef?.()
      },
    }

    let fallbackStarted = false
    const startPollingFallback = () => {
      if (fallbackStarted || settled) return
      fallbackStarted = true
      const link = startAnalyzePolling(jobId, onStatus, intervalMs, options, hooks)
      activeCancelRef = link.cancel
    }

    const cancelSse = startAnalyzeSse(jobId, onStatus, options, hooks, (err) => {
      if (settled) return
      log.debug('SSE unavailable, falling back to polling:', err instanceof Error ? err.message : String(err))
      startPollingFallback()
    })
    if (cancelSse == null) startPollingFallback()
    else activeCancelRef = cancelSse
  })

  return {
    promise,
    cancel: () => {
      if (settled) return
      settled = true
      activeCancelRef?.()
      rejectRef?.(new AnalyzePollCancelledError())
    },
  }
}

export function pollCoachHydration(
  jobId: string,
  onUpdate: (payload: CoachHydrationStatusPayload) => void,
  intervalMs = 2000,
): { promise: Promise<'complete' | 'fallback'>; cancel: () => void } {
  let settled = false
  let rejectRef: ((reason?: unknown) => void) | null = null
  let stopRef: (() => void) | null = null

  const promise = new Promise<'complete' | 'fallback'>((resolve, reject) => {
    rejectRef = reject
    let intervalId: ReturnType<typeof setInterval> | undefined

    const stop = () => {
      if (intervalId !== undefined) {
        clearInterval(intervalId)
        intervalId = undefined
      }
    }
    stopRef = stop

    const tick = async () => {
      try {
        const payload = await request<CoachHydrationStatusPayload>(`/analyze/${encodeURIComponent(jobId)}/coach`)
        onUpdate(payload)
        if (payload.status === 'complete' || payload.status === 'fallback') {
          stop()
          settled = true
          resolve(payload.status)
        }
      } catch (e) {
        stop()
        settled = true
        reject(e)
      }
    }

    void tick()
    intervalId = setInterval(() => {
      void tick()
    }, intervalMs)
  })

  return {
    promise,
    cancel: () => {
      if (settled) return
      settled = true
      stopRef?.()
      rejectRef?.(new AnalyzePollCancelledError())
    },
  }
}

export async function submitScore(payload: {
  recording_wav_base64: string
  recording_mime_type?: string
  section: unknown
  skill_nodes: string[]
  musical_tolerance_mode?: 'expressive' | 'technique'
  stem_confidence?: number | null
  instrument_confusion?: number | null
}): Promise<ScoreResult> {
  return request<ScoreResult>('/score', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function submitJamScore(payload: {
  recording_wav_base64?: string
  duration_seconds: number
  /** Legacy alias: accepted for compatibility, mapped to pitch-class weights. */
  scale_position_map?: Record<string, number>
  pitch_class_weight_map?: Record<string, number>
  position_weight_map?: Record<string, number>
  inferred_scale_label?: string | null
  inferred_mode?: string | null
  inference_confidence?: 'low' | 'medium' | 'high' | null
  track_id?: string | null
  track_label?: string | null
  track_key?: string | null
  track_bpm?: number | null
}): Promise<JamResult> {
  const pitchMap = payload.pitch_class_weight_map ?? payload.scale_position_map ?? {}
  return request<JamResult>('/jam-score', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recording_wav_base64: payload.recording_wav_base64 ?? '',
      duration_seconds: payload.duration_seconds,
      scale_position_map: pitchMap,
      pitch_class_weight_map: pitchMap,
      position_weight_map: payload.position_weight_map ?? {},
      inferred_scale_label: payload.inferred_scale_label ?? null,
      inferred_mode: payload.inferred_mode ?? null,
      inference_confidence: payload.inference_confidence ?? null,
      track_id: payload.track_id ?? null,
      track_label: payload.track_label ?? null,
      track_key: payload.track_key ?? null,
      track_bpm: payload.track_bpm ?? null,
    }),
  })
}

const QUICK_FEEDBACK_FALLBACK =
  'A few beats drifted — stay lighter on the pick and let each target note settle before you slide to the next.'

export async function submitQuickFeedback(
  payload: { accuracy_pattern: Array<'hit' | 'close' | 'miss' | 'vibrato'> },
  options?: { timeoutMs?: number },
): Promise<{ message: string }> {
  /** Server uses QUICK_FEEDBACK_TIMEOUT_SECONDS = 5; stay above that so we do not abort first. */
  const timeoutMs = options?.timeoutMs ?? 5500
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(`${API_BASE_URL}/quick-feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    })
    if (!res.ok) {
      return { message: QUICK_FEEDBACK_FALLBACK }
    }
    const data = (await res.json()) as { message?: string }
    const msg = typeof data.message === 'string' && data.message.trim() ? data.message.trim() : null
    return { message: msg ?? QUICK_FEEDBACK_FALLBACK }
  } catch {
    return { message: QUICK_FEEDBACK_FALLBACK }
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchOnboardingPlacementCoach(payload: {
  pitch_avg: number
  phrasing_avg: number
  timing_avg: number
  bend_error_cents_avg: number
  placement_confidence?: 'low' | 'medium' | 'high' | null
  reliability_flags?: string[]
}): Promise<{ coach_paragraph: string; coach_source?: 'ai' | 'template'; confidence_note?: string | null }> {
  return request<{ coach_paragraph: string; coach_source?: 'ai' | 'template'; confidence_note?: string | null }>('/onboarding-placement', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      placement_confidence: payload.placement_confidence ?? null,
      reliability_flags: payload.reliability_flags ?? [],
    }),
  })
}

/** Commit 70: ordered practice plan from profile + analyzed library job ids. */
export async function generatePracticePlan(payload: {
  player_profile?: PlayerProfilePayload
  job_ids: string[]
  duration_minutes?: number
  mood?: 'focused' | 'loose' | 'tired' | 'on_fire'
  /** Device-persisted lessons when the API job store has no in-memory results. */
  library_lessons?: LessonJSON[]
}): Promise<PracticePlanPayload> {
  return request<PracticePlanPayload>('/practice/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      player_profile: payload.player_profile ?? null,
      job_ids: payload.job_ids,
      duration_minutes: payload.duration_minutes ?? 25,
      mood: payload.mood ?? null,
      library_lessons: payload.library_lessons ?? [],
    }),
  })
}

/** Commit 162: adapt remaining plan slots after a completed slot. */
export async function adaptPracticePlan(payload: {
  plan: PracticePlanPayload
  slot_index: number
  slot_performance: PlanSlotPerformancePayload
}): Promise<PlanAdaptResponsePayload> {
  return request<PlanAdaptResponsePayload>('/session/plan/adapt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

/** Commit 65: backend-ranked next lesson suggestion from profile + library job ids. */
export async function fetchCurriculumSuggestion(payload: {
  player_profile?: PlayerProfilePayload
  job_ids: string[]
}): Promise<CurriculumSuggestion | null> {
  const body = {
    player_profile: payload.player_profile ?? null,
    job_ids: payload.job_ids,
  }
  const res = await request<CurriculumSuggestResponse>('/curriculum/suggest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const ranked = Array.isArray(res.ranked) ? res.ranked : []
  return ranked.length > 0 ? ranked[0]! : null
}

/** Commit 68: deterministic taste profile (no network on server). */
export async function deriveTasteProfile(payload: {
  spotify_profile?: SpotifyTasteProfile
  quiz_answers?: QuizAnswersPayload
  taste_source?: 'spotify' | 'manual'
}): Promise<TasteProfilePayload> {
  return request<TasteProfilePayload>('/taste/derive', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

/** Commit 67: JSON `authorize_url` for in-app browser / manual redirect. */
export async function initiateSpotifyAuth(
  clientSession: string,
  platform: 'native' | 'web',
): Promise<string> {
  const res = await fetch(
    `${API_BASE_URL}/auth/spotify?client_session=${encodeURIComponent(clientSession)}&format=json&platform=${platform}`,
  )
  const text = await res.text().catch(() => '')
  if (!res.ok) {
    throw new ApiError(res.status, parseFastApiDetail(text))
  }
  let data: { authorize_url?: string }
  try {
    data = JSON.parse(text) as { authorize_url?: string }
  } catch {
    throw new ApiError(502, 'Invalid Spotify start response')
  }
  const url = typeof data.authorize_url === 'string' ? data.authorize_url.trim() : ''
  if (!url) {
    throw new ApiError(502, 'Missing authorize_url from server')
  }
  return url
}

export async function fetchSpotifyTasteProfile(clientSession: string): Promise<SpotifyTasteProfile> {
  return request<SpotifyTasteProfile>(
    `/taste/spotify?client_session=${encodeURIComponent(clientSession)}`,
  )
}

export async function fetchSpotifyPlaybackState(clientSession: string): Promise<SpotifyPlaybackStatePayload> {
  return request<SpotifyPlaybackStatePayload>(
    `/spotify/playback?client_session=${encodeURIComponent(clientSession)}`,
  )
}

export async function disconnectSpotifyServer(clientSession: string): Promise<void> {
  const res = await fetch(
    `${API_BASE_URL}/auth/spotify?client_session=${encodeURIComponent(clientSession)}`,
    { method: 'DELETE' },
  )
  if (!res.ok && res.status !== 204) {
    const text = await res.text().catch(() => '')
    throw new ApiError(res.status, parseFastApiDetail(text))
  }
}

// ---- Spotify Search ----

/** GET /spotify/search — search the Spotify catalog. */
export async function spotifySearch(
  clientSession: string,
  query: string,
  options?: { type?: string; limit?: number; offset?: number },
): Promise<SpotifySearchResult> {
  const params = new URLSearchParams({ client_session: clientSession, q: query })
  if (options?.type) params.set('type', options.type)
  if (options?.limit != null) params.set('limit', String(options.limit))
  if (options?.offset != null) params.set('offset', String(options.offset))
  return request<SpotifySearchResult>(`/spotify/search?${params.toString()}`)
}

// ---- Spotify Recommendations ----

/** GET /spotify/recommendations — get track recommendations. */
export async function spotifyRecommendations(
  clientSession: string,
  options?: {
    seed_artists?: string
    seed_genres?: string
    seed_tracks?: string
    limit?: number
    market?: string
  },
): Promise<SpotifyRecommendationsResult> {
  const params = new URLSearchParams({ client_session: clientSession })
  if (options?.seed_artists) params.set('seed_artists', options.seed_artists)
  if (options?.seed_genres) params.set('seed_genres', options.seed_genres)
  if (options?.seed_tracks) params.set('seed_tracks', options.seed_tracks)
  if (options?.limit != null) params.set('limit', String(options.limit))
  if (options?.market) params.set('market', options.market)
  return request<SpotifyRecommendationsResult>(`/spotify/recommendations?${params.toString()}`)
}

/** GET /spotify/recommendations/available-genre-seeds — get available genre seeds. */
export async function spotifyAvailableGenreSeeds(
  clientSession: string,
): Promise<SpotifyAvailableGenreSeeds> {
  const params = new URLSearchParams({ client_session: clientSession })
  return request<SpotifyAvailableGenreSeeds>(`/spotify/recommendations/available-genre-seeds?${params.toString()}`)
}

// ---- Spotify Playlists ----

/** GET /spotify/playlists — get current user's playlists. */
export async function spotifyGetPlaylists(
  clientSession: string,
  options?: { limit?: number; offset?: number },
): Promise<SpotifyPlaylistList> {
  const params = new URLSearchParams({ client_session: clientSession })
  if (options?.limit != null) params.set('limit', String(options.limit))
  if (options?.offset != null) params.set('offset', String(options.offset))
  return request<SpotifyPlaylistList>(`/spotify/playlists?${params.toString()}`)
}

/** GET /spotify/playlists/{playlist_id} — get a playlist by ID. */
export async function spotifyGetPlaylist(
  clientSession: string,
  playlistId: string,
  options?: { market?: string; fields?: string },
): Promise<SpotifyPlaylistDetail> {
  const params = new URLSearchParams({ client_session: clientSession })
  if (options?.market) params.set('market', options.market)
  if (options?.fields) params.set('fields', options.fields)
  return request<SpotifyPlaylistDetail>(
    `/spotify/playlists/${encodeURIComponent(playlistId)}?${params.toString()}`,
  )
}

/** GET /spotify/playlists/{playlist_id}/items — get items in a playlist. */
export async function spotifyGetPlaylistItems(
  clientSession: string,
  playlistId: string,
  options?: { limit?: number; offset?: number; market?: string; fields?: string },
): Promise<SpotifyPlaylistItems> {
  const params = new URLSearchParams({ client_session: clientSession })
  if (options?.limit != null) params.set('limit', String(options.limit))
  if (options?.offset != null) params.set('offset', String(options.offset))
  if (options?.market) params.set('market', options.market)
  if (options?.fields) params.set('fields', options.fields)
  return request<SpotifyPlaylistItems>(
    `/spotify/playlists/${encodeURIComponent(playlistId)}/items?${params.toString()}`,
  )
}

// ---- Spotify Player Controls ----

/** PUT /spotify/player/play — start/resume playback. */
export async function spotifyPlayerPlay(
  clientSession: string,
  options?: {
    device_id?: string
    context_uri?: string
    uris?: string
    position_ms?: number
  },
): Promise<void> {
  const params = new URLSearchParams({ client_session: clientSession })
  if (options?.device_id) params.set('device_id', options.device_id)
  if (options?.context_uri) params.set('context_uri', options.context_uri)
  if (options?.uris) params.set('uris', options.uris)
  if (options?.position_ms != null) params.set('position_ms', String(options.position_ms))
  const res = await fetch(`${API_BASE_URL}/spotify/player/play?${params.toString()}`, { method: 'PUT' })
  if (!res.ok && res.status !== 204) {
    const text = await res.text().catch(() => '')
    throw new ApiError(res.status, parseFastApiDetail(text))
  }
}

/** PUT /spotify/player/pause — pause playback. */
export async function spotifyPlayerPause(
  clientSession: string,
  deviceId?: string,
): Promise<void> {
  const params = new URLSearchParams({ client_session: clientSession })
  if (deviceId) params.set('device_id', deviceId)
  const res = await fetch(`${API_BASE_URL}/spotify/player/pause?${params.toString()}`, { method: 'PUT' })
  if (!res.ok && res.status !== 204) {
    const text = await res.text().catch(() => '')
    throw new ApiError(res.status, parseFastApiDetail(text))
  }
}

/** POST /spotify/player/next — skip to next track. */
export async function spotifyPlayerNext(
  clientSession: string,
  deviceId?: string,
): Promise<void> {
  const params = new URLSearchParams({ client_session: clientSession })
  if (deviceId) params.set('device_id', deviceId)
  const res = await fetch(`${API_BASE_URL}/spotify/player/next?${params.toString()}`, { method: 'POST' })
  if (!res.ok && res.status !== 204) {
    const text = await res.text().catch(() => '')
    throw new ApiError(res.status, parseFastApiDetail(text))
  }
}

/** POST /spotify/player/previous — skip to previous track. */
export async function spotifyPlayerPrevious(
  clientSession: string,
  deviceId?: string,
): Promise<void> {
  const params = new URLSearchParams({ client_session: clientSession })
  if (deviceId) params.set('device_id', deviceId)
  const res = await fetch(`${API_BASE_URL}/spotify/player/previous?${params.toString()}`, { method: 'POST' })
  if (!res.ok && res.status !== 204) {
    const text = await res.text().catch(() => '')
    throw new ApiError(res.status, parseFastApiDetail(text))
  }
}

/** PUT /spotify/player/seek — seek to position in current track. */
export async function spotifyPlayerSeek(
  clientSession: string,
  positionMs: number,
  deviceId?: string,
): Promise<void> {
  const params = new URLSearchParams({ client_session: clientSession, position_ms: String(positionMs) })
  if (deviceId) params.set('device_id', deviceId)
  const res = await fetch(`${API_BASE_URL}/spotify/player/seek?${params.toString()}`, { method: 'PUT' })
  if (!res.ok && res.status !== 204) {
    const text = await res.text().catch(() => '')
    throw new ApiError(res.status, parseFastApiDetail(text))
  }
}

/** Commit 85: plain-language theory rationale for a chord in a key context. */
export async function fetchTheoryAnnotation(payload: {
  key: string
  chord: string
  chord_function: string
}): Promise<{ rationale: string }> {
  return request<{ rationale: string }>('/theory/annotation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

// ---- Commit 109: Beat grid recompute API ----------------------------------

/** Trigger async beat grid recompute. Poll with `pollBeatGridRecomputeStatus()`. */
export async function triggerBeatGridRecompute(
  jobId: string,
  params: { time_signature?: string; bpm_override?: number },
): Promise<{ job_id: string; status: string }> {
  return request<{ job_id: string; status: string }>(
    `/analyze/${encodeURIComponent(jobId)}/beat-grid/recompute`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
  )
}

/** Poll beat grid recompute status until terminal state. */
export async function getBeatGridRecomputeStatus(
  jobId: string,
): Promise<import('@/src/types').BeatGridRecomputeResponse> {
  return request<import('@/src/types').BeatGridRecomputeResponse>(
    `/analyze/${encodeURIComponent(jobId)}/beat-grid/recompute`,
  )
}

/** Poll recompute status with callbacks until complete/failed. Returns final status. */
export async function pollBeatGridRecompute(
  jobId: string,
  onStatus: (resp: import('@/src/types').BeatGridRecomputeResponse) => void,
  intervalMs: number = 1500,
): Promise<import('@/src/types').BeatGridRecomputeResponse> {
  const terminal = new Set<string>(['complete', 'failed'])
  while (true) {
    const resp = await getBeatGridRecomputeStatus(jobId)
    onStatus(resp)
    if (terminal.has(resp.status)) return resp
    await new Promise((r) => setTimeout(r, intervalMs))
  }
}

// ---- Commit 109: Analysis Correction APIs ----------------------------------

import type { CorrectionHistory, CorrectionRecord } from '@/src/types'

export type { CorrectionRecord, CorrectionHistory } from '@/src/types'

export async function correctChord(
  jobId: string,
  beatIndex: number,
  payload: { chord: string; reason?: string },
): Promise<CorrectionRecord> {
  return request<CorrectionRecord>(`/analyze/${jobId}/chord/${beatIndex}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function correctSoloNote(
  jobId: string,
  noteIndex: number,
  payload: {
    pitch?: number
    start_time?: number
    duration?: number
    velocity?: number
    string?: number
    fret?: number
    technique?: string[]
    reason?: string
  },
): Promise<CorrectionRecord> {
  return request<CorrectionRecord>(`/analyze/${jobId}/solo-note/${noteIndex}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function overrideVoicing(
  jobId: string,
  beatIndex: number,
  payload: { voicing_shape: string; reason?: string },
): Promise<CorrectionRecord> {
  return request<CorrectionRecord>(`/analyze/${jobId}/chord/${beatIndex}/voicing`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function getCorrectionHistory(jobId: string): Promise<CorrectionHistory> {
  return request<CorrectionHistory>(`/analyze/${jobId}/corrections`)
}

export async function revertCorrection(
  jobId: string,
  correctionIndex: number,
): Promise<CorrectionRecord> {
  return request<CorrectionRecord>(`/analyze/${jobId}/corrections/revert`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ correction_index: correctionIndex }),
  })
}

export async function exportCorrections(
  jobId: string,
  payload: { include_solo_notes?: boolean; include_voicings?: boolean; format?: 'json' | 'csv' },
): Promise<{ format: string; data: unknown; count: number }> {
  return request(`/analyze/${jobId}/corrections/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

// ---- Commit 116: Chord enrichment status API ----------------------------------

/** Chord enrichment status response from GET /analyze/{job_id}/chord-enrichment. */
export interface ChordEnrichmentStatus {
  status: 'pending' | 'processing' | 'complete' | 'skipped'
  total_events: number
  corrected_events: number
  llm_latency_p50: number | null
  llm_latency_p95: number | null
  fallback_reason: string | null
}

/** Poll chord enrichment status for a completed analysis job. */
export async function fetchChordEnrichmentStatus(jobId: string): Promise<ChordEnrichmentStatus> {
  return request<ChordEnrichmentStatus>(
    `/analyze/${encodeURIComponent(jobId)}/chord-enrichment`,
  )
}

// ---- Commit 159: user feedback APIs ---------------------------------------

export async function submitFeedback(jobId: string, payload: FeedbackSubmission): Promise<FeedbackRecord> {
  return request<FeedbackRecord>(`/analyze/${encodeURIComponent(jobId)}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function revertFeedbackRecord(
  jobId: string,
  feedbackType: FeedbackSubmission['feedback_type'],
  eventIndex: number,
): Promise<FeedbackRecord> {
  return request<FeedbackRecord>(`/analyze/${encodeURIComponent(jobId)}/feedback/revert`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ feedback_type: feedbackType, event_index: eventIndex }),
  })
}

export async function fetchFeedbackExport(
  jobId: string,
  split: FeedbackExportSplit,
): Promise<FeedbackExportResponse> {
  return request<FeedbackExportResponse>(
    `/analyze/${encodeURIComponent(jobId)}/feedback/export?split=${encodeURIComponent(split)}`,
  )
}
