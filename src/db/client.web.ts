import { tryHomeSuggestionFromLesson } from '@/src/db/homeSuggestionFromLesson'
import { tryLibraryHomeSuggestion } from '@/src/db/homeSuggestionFromLicks'
import { dedupeLessonRows, lessonRowFields, lessonShouldReplace } from '@/src/db/lessonIdentity'
import {
    getHarmoniqIdbHandle,
    idbClearPracticeStores,
    idbLoadEverything,
    idbPersistAnalytics,
    idbPersistAppliedSessions,
    idbPersistFeedback,
    idbPersistJams,
    idbPersistLessons,
    idbPersistLicks,
    idbPersistPlanCompletions,
    idbPersistPracticePlans,
    idbPersistPrefs,
    idbPersistSessions,
    idbPersistSkillNodes,
    idbReadLessonCache,
    openHarmoniqIdb,
    setHarmoniqIdbHandle,
    type IdbHydration,
} from '@/src/db/idbWeb'
import {
    DEFAULT_SKILL_NODES,
    PREF_EXPERIENCE_LEVEL,
    PREF_ONBOARDING_COMPLETE,
    PREF_TASTE_PROFILE_JSON,
} from '@/src/db/schema'
import type {
    AnalyticsEventRow,
    AppliedSessionRow,
    CommitScoredSessionInput,
    CommitScoredSessionResult,
    FinalizePracticePlanInput,
    GhostReferenceRow,
    HomeSuggestion,
    JamSnapshotInsertInput,
    JamSnapshotRow,
    LatestSessionSongRow,
    LessonListRow,
    LessonPersistRow,
    LickInsertInput,
    LickRow,
    NodeSessionSnippet,
    PracticePlanCompletionInsertInput,
    PracticePlanCompletionRow,
    PracticePlanRow,
    PracticePlanStartInput,
    PracticePlanStateUpdate,
    PracticePlanStatus,
    ReviewSkillUpdateInput,
    SessionArchiveRow,
    SessionInsertInput,
    SessionJournalRow,
    SkillNodeRow,
    UserFeedbackInsertInput,
    UserFeedbackRow,
    UserFeedbackStats,
} from '@/src/db/types'
import { formatJournalPlainText } from '@/src/settings/formatJournalExport'
import { deriveSkillNodeAfterSession } from '@/src/spaced/sm2'
import { computeSkillMutations, type NoteAccuracyBeats } from '@/src/session/skillMutator'
import { buildFeedbackStats } from '@/src/utils/feedback'
import { createLogger } from '@/src/utils/logger'
import type { LessonJSON, TasteProfilePayload } from '@/src/types'

const log = createLogger('[db/web]')

const skillNodes = new Map<string, SkillNodeRow>()
/** Newest-first (matches native `ORDER BY date DESC`). */
const sessionLog: SessionArchiveRow[] = []
const sessionSongLog: LatestSessionSongRow[] = []
const appPrefs = new Map<string, string>()
const licks: LickRow[] = []
const lessonCatalog: LessonPersistRow[] = []
const jamSnapshots: JamSnapshotInsertInput[] = []
const planCompletions: PracticePlanCompletionRow[] = []
const practicePlans: PracticePlanRow[] = []
const userFeedback: UserFeedbackRow[] = []
/** Newest-first (matches native `ORDER BY timestamp DESC, id DESC`). */
const analyticsEvents: AnalyticsEventRow[] = []
/** Commit 164: scored sessions that already applied mastery. */
const appliedSessions: AppliedSessionRow[] = []

let initPromise: Promise<void> | null = null

function defaultSkillRow(def: { id: string; label: string }): SkillNodeRow {
  return {
    id: def.id,
    label: def.label,
    score: 0,
    sessions_count: 0,
    last_session_date: null,
    easiness_factor: 2.5,
    interval_days: 1,
    next_review_date: null,
    sm2_repetitions: 0,
    technique_roll_json: null,
    schema_version: 1,
  }
}

function seedWebSkillNodes(): void {
  if (skillNodes.size > 0) return
  for (const n of DEFAULT_SKILL_NODES) {
    skillNodes.set(n.id, defaultSkillRow(n))
  }
}

function mergeSkillNodesWithDefaults(): void {
  for (const n of DEFAULT_SKILL_NODES) {
    if (!skillNodes.has(n.id)) skillNodes.set(n.id, defaultSkillRow(n))
  }
}

function rebuildSessionSongLogFromSessions(): void {
  sessionSongLog.length = 0
  const chronological = [...sessionLog].sort((a, b) => a.date.localeCompare(b.date))
  for (const s of chronological) {
    if (s.song_title?.trim()) {
      sessionSongLog.push({
        song_title: s.song_title.trim(),
        artist: s.artist,
        section_label: s.section_label,
        date: s.date,
      })
    }
  }
}

function applySkillNodesFromIdb(rows: SkillNodeRow[]): void {
  skillNodes.clear()
  const byId = new Map(rows.map((r) => [r.id, r]))
  for (const n of DEFAULT_SKILL_NODES) {
    const existing = byId.get(n.id)
    if (existing) {
      skillNodes.set(n.id, {
        ...defaultSkillRow(n),
        ...existing,
        technique_roll_json: existing.technique_roll_json ?? null,
        schema_version: existing.schema_version ?? 1,
      })
    } else {
      skillNodes.set(n.id, defaultSkillRow(n))
    }
  }
}

function applyHydration(h: IdbHydration): void {
  appPrefs.clear()
  for (const p of h.prefs) {
    appPrefs.set(p.key, p.value)
  }
  sessionLog.length = 0
  const sessionsSorted = [...h.sessions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  sessionLog.push(...sessionsSorted)
  rebuildSessionSongLogFromSessions()
  if (h.skillNodes.length > 0) {
    applySkillNodesFromIdb(h.skillNodes)
  } else {
    skillNodes.clear()
  }
  licks.length = 0
  licks.push(
    ...h.licks.map((row) => ({
      ...row,
      stems_json: row.stems_json ?? null,
    })),
  )
  jamSnapshots.length = 0
  const jamsSorted = [...h.jams].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  jamSnapshots.push(...jamsSorted)
  planCompletions.length = 0
  const plansSorted = [...(h.planCompletions ?? [])].sort((a, b) =>
    a.completed_at < b.completed_at ? 1 : a.completed_at > b.completed_at ? -1 : 0,
  )
  planCompletions.push(...plansSorted)
  practicePlans.length = 0
  practicePlans.push(
    ...[...(h.practicePlans ?? [])].sort((a, b) =>
      a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0,
    ),
  )
  userFeedback.length = 0
  userFeedback.push(
    ...[...(h.feedback ?? [])].sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0)),
  )
  analyticsEvents.length = 0
  analyticsEvents.push(...sortAnalyticsEvents(h.analyticsEvents ?? []))
  appliedSessions.length = 0
  appliedSessions.push(...(h.appliedSessions ?? []))
  lessonCatalog.length = 0
  lessonCatalog.push(...(h.lessons ?? []).map((row) => ({ ...row })))
}

async function flushPrefs(): Promise<void> {
  await idbPersistPrefs(getHarmoniqIdbHandle(), appPrefs)
}

async function flushSessions(): Promise<void> {
  await idbPersistSessions(getHarmoniqIdbHandle(), sessionLog)
}

async function flushSkillNodes(): Promise<void> {
  await idbPersistSkillNodes(getHarmoniqIdbHandle(), Array.from(skillNodes.values()))
}

async function flushLicks(): Promise<void> {
  await idbPersistLicks(getHarmoniqIdbHandle(), licks)
}

async function flushJams(): Promise<void> {
  await idbPersistJams(getHarmoniqIdbHandle(), jamSnapshots)
}

async function flushPlanCompletions(): Promise<void> {
  await idbPersistPlanCompletions(getHarmoniqIdbHandle(), planCompletions)
}

async function flushPracticePlans(): Promise<void> {
  await idbPersistPracticePlans(getHarmoniqIdbHandle(), practicePlans)
}

async function flushLessons(): Promise<void> {
  await idbPersistLessons(getHarmoniqIdbHandle(), lessonCatalog)
}

async function flushFeedback(): Promise<void> {
  await idbPersistFeedback(getHarmoniqIdbHandle(), userFeedback)
}

async function flushAnalytics(): Promise<void> {
  await idbPersistAnalytics(getHarmoniqIdbHandle(), analyticsEvents)
}

async function flushAppliedSessions(): Promise<void> {
  await idbPersistAppliedSessions(getHarmoniqIdbHandle(), appliedSessions)
}

function sortAnalyticsEvents(rows: AnalyticsEventRow[]): AnalyticsEventRow[] {
  return [...rows].sort((a, b) => {
    if (a.timestamp !== b.timestamp) return a.timestamp < b.timestamp ? 1 : -1
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0
  })
}

/**
 * Web: IndexedDB mirrors practice tables + prefs; lesson JSON cached separately (PRIORITIES §38).
 */
export async function initDb(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      try {
        const db = await openHarmoniqIdb()
        setHarmoniqIdbHandle(db)
        if (db) {
          const h = await idbLoadEverything(db)
          applyHydration(h)
          if (lessonCatalog.length === 0 && h.lesson) {
            const lesson = h.lesson
            const id = typeof lesson.job_id === 'string' ? lesson.job_id.trim() : ''
            if (id && !id.startsWith('lick-')) {
              const sectionCount = Array.isArray(lesson.sections) ? lesson.sections.length : 0
              lessonCatalog.push({
                job_id: id,
                lesson_json: JSON.stringify(lesson),
                song_title: typeof lesson.song_title === 'string' ? lesson.song_title : null,
                artist: typeof lesson.artist === 'string' ? lesson.artist : null,
                analyzed_at: new Date().toISOString(),
                section_count: sectionCount,
              })
              await flushLessons()
            }
          }
          const { kept, removedJobIds } = dedupeLessonRows(lessonCatalog)
          if (removedJobIds.length > 0) {
            lessonCatalog.length = 0
            lessonCatalog.push(...kept)
            await flushLessons()
          }
        }
      } catch (e) {
        if (__DEV__) log.warn('IndexedDB init failed — using memory only', e)
        setHarmoniqIdbHandle(null)
      }
      seedWebSkillNodes()
      mergeSkillNodesWithDefaults()
    })()
  }
  await initPromise
}

function sessionRowFromInput(input: SessionInsertInput): SessionArchiveRow {
  const snap = input.review_snapshot ?? null
  return {
    id: input.id,
    song_title: input.song_title,
    artist: input.artist,
    section_label: input.section_label,
    date: input.date,
    coach_review: input.coach_review,
    pitch_accuracy: input.pitch_accuracy,
    phrasing_score: input.phrasing_score,
    nodes_targeted: input.nodes_targeted ?? [],
    has_review_snapshot: snap != null && snap.trim() !== '',
    waveform_user_path: input.waveform_user_path ?? null,
    waveform_ref_path: input.waveform_ref_path ?? null,
    review_snapshot: snap,
    job_id: input.job_id ?? null,
    section_index: typeof input.section_index === 'number' ? input.section_index : null,
    is_ghost_reference: input.is_ghost_reference === true,
    ghost_anchor_sec:
      typeof input.ghost_anchor_sec === 'number' && Number.isFinite(input.ghost_anchor_sec)
        ? input.ghost_anchor_sec
        : null,
    ghost_audio_base64: input.ghost_audio_base64 ?? null,
    ghost_recording_mime: input.ghost_recording_mime ?? null,
    mood: input.mood ?? null,
  }
}

export async function insertSessionRow(input: SessionInsertInput): Promise<void> {
  await initDb()
  insertSessionRowInMemory(input)
  await flushSessions()
}

function insertSessionRowInMemory(input: SessionInsertInput): void {
  const row = sessionRowFromInput(input)
  const i = sessionLog.findIndex((x) => x.id === row.id)
  if (i >= 0) sessionLog[i] = row
  else sessionLog.unshift(row)
  // Mirror native `ORDER BY date DESC` for the latest-song lookup; an append
  // here let stale/duplicate entries shadow the newest row (Commit 17 contract).
  rebuildSessionSongLogFromSessions()
}

export async function getSessionCount(): Promise<number> {
  return sessionLog.length
}

export async function listSessionsJournal(): Promise<SessionJournalRow[]> {
  await initDb()
  seedWebSkillNodes()
  return [...sessionLog]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .map((r) => ({
      id: r.id,
      song_title: r.song_title,
      artist: r.artist,
      section_label: r.section_label,
      date: r.date,
      coach_review: r.coach_review,
      pitch_accuracy: r.pitch_accuracy,
      phrasing_score: r.phrasing_score,
      nodes_targeted: r.nodes_targeted,
      has_review_snapshot: r.has_review_snapshot,
      waveform_user_path: r.waveform_user_path,
      waveform_ref_path: r.waveform_ref_path,
      job_id: r.job_id ?? null,
      section_index: r.section_index ?? null,
      is_ghost_reference: r.is_ghost_reference ?? false,
      ghost_anchor_sec: r.ghost_anchor_sec ?? null,
      ghost_audio_base64: r.ghost_audio_base64 ?? null,
      ghost_recording_mime: r.ghost_recording_mime ?? null,
      mood: r.mood ?? null,
    }))
}

export async function listSessionsArchive(): Promise<SessionArchiveRow[]> {
  seedWebSkillNodes()
  return [...sessionLog].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}

export async function getSessionById(id: string): Promise<SessionArchiveRow | null> {
  seedWebSkillNodes()
  return sessionLog.find((x) => x.id === id) ?? null
}

export async function getLatestSessionSnippetForNode(nodeId: string): Promise<NodeSessionSnippet | null> {
  seedWebSkillNodes()
  const sorted = [...sessionLog].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  for (const s of sorted) {
    if (s.nodes_targeted.includes(nodeId)) {
      return {
        coach_review: s.coach_review,
        date: s.date,
        pitch_accuracy: s.pitch_accuracy,
        phrasing_score: s.phrasing_score,
      }
    }
  }
  return null
}

export async function getAllSkillNodes(): Promise<SkillNodeRow[]> {
  seedWebSkillNodes()
  return Array.from(skillNodes.values()).sort((a, b) => a.id.localeCompare(b.id))
}

function pickEarliestDueSkillNode(nodes: SkillNodeRow[]): SkillNodeRow | null {
  if (nodes.length === 0) return null
  return [...nodes].sort((a, b) => {
    const ad = a.next_review_date
    const bd = b.next_review_date
    if (ad == null && bd == null) return a.id.localeCompare(b.id)
    if (ad == null) return -1
    if (bd == null) return 1
    if (ad === bd) return a.id.localeCompare(b.id)
    return ad < bd ? -1 : 1
  })[0]
}

export async function getAppPref(key: string): Promise<string | null> {
  seedWebSkillNodes()
  return appPrefs.get(key) ?? null
}

export async function setAppPref(key: string, value: string): Promise<void> {
  seedWebSkillNodes()
  appPrefs.set(key, value)
  await flushPrefs()
}

export async function getOnboardingComplete(): Promise<boolean> {
  const v = await getAppPref(PREF_ONBOARDING_COMPLETE)
  return v === '1'
}

export async function setOnboardingComplete(): Promise<void> {
  await setAppPref(PREF_ONBOARDING_COMPLETE, '1')
}

async function seedPlacementBaseline(aggregatedNodeScores: Record<string, number>): Promise<void> {
  seedWebSkillNodes()
  for (const n of DEFAULT_SKILL_NODES) {
    const raw = aggregatedNodeScores[n.id]
    const sessionScore =
      typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0.05, Math.min(1, raw)) : 0.15
    const u = deriveSkillNodeAfterSession(
      {
        score: 0,
        easiness_factor: 2.5,
        interval_days: 1,
        sm2_repetitions: 0,
        sessions_count: 0,
      },
      sessionScore,
    )
    const row = skillNodes.get(n.id)
    if (!row) continue
    skillNodes.set(n.id, {
      ...row,
      score: u.score,
      easiness_factor: u.easiness_factor,
      interval_days: u.interval_days,
      sm2_repetitions: u.sm2_repetitions,
      next_review_date: u.next_review_date,
      sessions_count: u.sessions_count,
      last_session_date: u.last_session_date,
    })
  }
}

let placementCommitChain = Promise.resolve()

export async function commitPlacementOnboarding(aggregatedNodeScores: Record<string, number>): Promise<void> {
  placementCommitChain = placementCommitChain.then(async () => {
    if (await getOnboardingComplete()) return
    await seedPlacementBaseline(aggregatedNodeScores)
    await setOnboardingComplete()
    await flushSkillNodes()
  })
  await placementCommitChain
}

/** Commit 69: taste quiz completion — `TasteProfile` prefs + experience-mapped skill scores. */
export async function commitTasteQuizProfile(
  taste: TasteProfilePayload,
  experienceLevel: 'beginner' | 'intermediate' | 'advanced',
): Promise<void> {
  seedWebSkillNodes()
  const tier = experienceLevel === 'beginner' ? 0.2 : experienceLevel === 'advanced' ? 0.7 : 0.5
  await setAppPref(PREF_TASTE_PROFILE_JSON, JSON.stringify(taste))
  await setAppPref(PREF_EXPERIENCE_LEVEL, experienceLevel)
  const rows = await getAllSkillNodes()
  for (const n of DEFAULT_SKILL_NODES) {
    const row = rows.find((r) => r.id === n.id)
    if (!row) continue
    const u = deriveSkillNodeAfterSession(
      {
        score: row.score,
        easiness_factor: row.easiness_factor,
        interval_days: row.interval_days,
        sm2_repetitions: row.sm2_repetitions,
        sessions_count: row.sessions_count,
      },
      tier,
    )
    skillNodes.set(n.id, {
      ...row,
      score: u.score,
      easiness_factor: u.easiness_factor,
      interval_days: u.interval_days,
      sm2_repetitions: u.sm2_repetitions,
      next_review_date: u.next_review_date,
      sessions_count: u.sessions_count,
      last_session_date: u.last_session_date,
    })
  }
  await flushSkillNodes()
}

export async function getLatestSessionWithSong(): Promise<LatestSessionSongRow | null> {
  seedWebSkillNodes()
  for (let i = sessionSongLog.length - 1; i >= 0; i--) {
    const s = sessionSongLog[i]
    if (s.song_title.trim()) return s
  }
  return null
}

export async function getHomeSuggestion(): Promise<HomeSuggestion> {
  await initDb()
  const song = await getLatestSessionWithSong()
  if (!song) {
    const licks = await getLicks()
    const lib = tryLibraryHomeSuggestion(licks)
    if (lib) return lib
    const { useLessonStore } = await import('@/src/stores/lessonStore')
    let lesson = useLessonStore.getState().lesson
    if (!lesson) {
      lesson = await idbReadLessonCache(getHarmoniqIdbHandle())
    }
    const active = tryHomeSuggestionFromLesson(lesson)
    if (active) return active
    return { kind: 'cold_start' }
  }
  const nodes = await getAllSkillNodes()
  const node = pickEarliestDueSkillNode(nodes)
  if (!node) {
    const licks = await getLicks()
    const lib = tryLibraryHomeSuggestion(licks)
    if (lib) return lib
    const { useLessonStore } = await import('@/src/stores/lessonStore')
    let lesson = useLessonStore.getState().lesson
    if (!lesson) {
      lesson = await idbReadLessonCache(getHarmoniqIdbHandle())
    }
    const active = tryHomeSuggestionFromLesson(lesson)
    if (active) return active
    return { kind: 'cold_start' }
  }
  return { kind: 'ready', node, song }
}

function applyReviewSkillUpdatesInMemory(input: ReviewSkillUpdateInput): void {
  seedWebSkillNodes()
  for (const id of input.targeted_node_ids) {
    const row = skillNodes.get(id)
    if (!row) continue
    const sessionScore = input.node_scores[id]
    if (typeof sessionScore !== 'number' || !Number.isFinite(sessionScore)) continue
    const confidence = input.node_confidence_map?.[id]
    const reliability = input.node_reliability_map?.[id]
    const u = deriveSkillNodeAfterSession(
      {
        score: row.score,
        easiness_factor: row.easiness_factor,
        interval_days: row.interval_days,
        sm2_repetitions: row.sm2_repetitions,
        sessions_count: row.sessions_count,
      },
      sessionScore,
      {
        accuracyScore01: input.session_accuracy01 ?? sessionScore,
        timingStability01: input.session_timing_stability01 ?? sessionScore,
        reliabilityScore01: typeof reliability === 'number' ? reliability : undefined,
        confidence: confidence === 'low' || confidence === 'medium' || confidence === 'high' ? confidence : undefined,
        reliabilityFlags: input.reliability_flags ?? [],
      },
    )
    skillNodes.set(id, {
      ...row,
      score: u.score,
      easiness_factor: u.easiness_factor,
      interval_days: u.interval_days,
      sm2_repetitions: u.sm2_repetitions,
      next_review_date: u.next_review_date,
      sessions_count: u.sessions_count,
      last_session_date: u.last_session_date,
    })
  }
}

/** Technique EMA + rolling history; reads post-SM-2 rows so ordering matches Review. */
function applyTechniqueEmaInMemory(beats: NoteAccuracyBeats, section: unknown): void {
  seedWebSkillNodes()
  const nodesById = new Map(
    Array.from(skillNodes.values()).map((n) => [
      n.id,
      { score: n.score, technique_roll_json: n.technique_roll_json ?? null },
    ]),
  )
  const updates = computeSkillMutations({ nodesById, beats, section })
  for (const u of updates) {
    const row = skillNodes.get(u.id)
    if (!row) continue
    skillNodes.set(u.id, {
      ...row,
      score: u.score,
      technique_roll_json: u.technique_roll_json,
    })
  }
}

/**
 * Commit 164: atomic + idempotent scored-session write.
 * Replays with the same `session.id` are no-ops via the `applied_sessions` ledger.
 */
export async function commitScoredSession(
  input: CommitScoredSessionInput,
): Promise<CommitScoredSessionResult> {
  await initDb()
  seedWebSkillNodes()
  const sessionId = input.session.id
  if (appliedSessions.some((row) => row.session_id === sessionId)) {
    return { applied: false }
  }
  insertSessionRowInMemory(input.session)
  applyReviewSkillUpdatesInMemory(input.reviewUpdates)
  if (input.applyTechniqueEma) {
    applyTechniqueEmaInMemory(input.beats, input.section)
  }
  appliedSessions.push({
    session_id: sessionId,
    applied_at: new Date().toISOString(),
    plan_id: input.plan_id ?? null,
  })
  if (input.plan_id) {
    const plan = practicePlans.find((row) => row.plan_id === input.plan_id)
    if (plan) plan.session_id = sessionId
  }
  await flushSessions()
  await flushSkillNodes()
  await flushAppliedSessions()
  if (input.plan_id) await flushPracticePlans()
  return { applied: true }
}

/** Commit 164: completion history + session row + plan status together (best-effort on web). */
export async function finalizePracticePlan(input: FinalizePracticePlanInput): Promise<void> {
  await initDb()
  const plan = practicePlans.find((row) => row.plan_id === input.plan_id)
  if (plan?.status === 'completed') return
  const row: PracticePlanCompletionRow = {
    id: input.completion.id,
    completed_at: input.completion.completed_at,
    plan_json: input.completion.plan_json,
  }
  const i = planCompletions.findIndex((x) => x.id === row.id)
  if (i >= 0) planCompletions[i] = row
  else planCompletions.unshift(row)
  insertSessionRowInMemory(input.session)
  if (plan) {
    plan.status = 'completed'
    plan.updated_at = new Date().toISOString()
  }
  await flushPlanCompletions()
  await flushSessions()
  if (plan) await flushPracticePlans()
}

export async function insertJamSnapshotRow(input: JamSnapshotInsertInput): Promise<void> {
  seedWebSkillNodes()
  const pitchMap = input.pitch_class_weight_map ?? input.scale_position_map ?? {}
  const row: JamSnapshotInsertInput = {
    ...input,
    scale_position_map: { ...pitchMap },
    pitch_class_weight_map: { ...pitchMap },
    position_weight_map: { ...(input.position_weight_map ?? {}) },
    inferred_scale_label: input.inferred_scale_label ?? null,
    inferred_mode: input.inferred_mode ?? null,
    inference_confidence: input.inference_confidence ?? null,
    track_id: input.track_id ?? null,
    track_label: input.track_label ?? null,
    track_key: input.track_key ?? null,
    track_bpm: input.track_bpm ?? null,
    reliability_tags: [...(input.reliability_tags ?? [])],
    reliability_confidence: input.reliability_confidence ?? null,
    reliability_signal_quality: input.reliability_signal_quality ?? null,
    summary_bundle_json: input.summary_bundle_json ?? null,
    phrases_json: input.phrases_json ?? null,
    summary_status: input.summary_status ?? null,
    backing_source: input.backing_source ?? null,
    backing_key: input.backing_key ?? null,
    backing_bpm: input.backing_bpm ?? null,
    backing_progression: [...(input.backing_progression ?? [])],
    backing_prompt: input.backing_prompt ?? null,
    backing_provider: input.backing_provider ?? null,
    backing_duration_ms: input.backing_duration_ms ?? null,
  }
  // Mirror native `INSERT OR REPLACE`: same id must replace, not duplicate
  // (Commit 17 contract).
  const i = jamSnapshots.findIndex((x) => x.id === row.id)
  if (i >= 0) jamSnapshots[i] = row
  else jamSnapshots.unshift(row)
  await flushJams()
}

export async function updateJamSnapshotSummary(
  id: string,
  input: {
    summary_bundle_json: string | null
    coach_summary: string
    summary_status: 'pending' | 'ready' | 'failed' | 'skipped'
  },
): Promise<void> {
  seedWebSkillNodes()
  const index = jamSnapshots.findIndex((row) => row.id === id)
  if (index < 0) {
    throw new Error(`Jam snapshot ${id} not found`)
  }
  jamSnapshots[index] = {
    ...jamSnapshots[index]!,
    summary_bundle_json: input.summary_bundle_json,
    coach_summary: input.coach_summary,
    summary_status: input.summary_status,
  }
  await flushJams()
}

export async function listJamSnapshots(): Promise<JamSnapshotRow[]> {
  seedWebSkillNodes()
  return [...jamSnapshots]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .map((j) => ({
      id: j.id,
      date: j.date,
      duration_seconds: j.duration_seconds,
      scale_position_map: { ...(j.pitch_class_weight_map ?? j.scale_position_map ?? {}) },
      pitch_class_weight_map: { ...(j.pitch_class_weight_map ?? j.scale_position_map ?? {}) },
      position_weight_map: { ...(j.position_weight_map ?? {}) },
      inferred_scale_label: j.inferred_scale_label ?? null,
      inferred_mode: j.inferred_mode ?? null,
      inference_confidence: j.inference_confidence ?? null,
      track_id: j.track_id ?? null,
      track_label: j.track_label ?? null,
      track_key: j.track_key ?? null,
      track_bpm: j.track_bpm ?? null,
      reliability_tags: [...(j.reliability_tags ?? [])],
      reliability_confidence: j.reliability_confidence ?? null,
      reliability_signal_quality: typeof j.reliability_signal_quality === 'number' ? j.reliability_signal_quality : null,
      recurring_gestures: [...(j.recurring_gestures ?? [])],
      coach_summary: j.coach_summary,
      summary_bundle_json: j.summary_bundle_json ?? null,
      phrases_json: j.phrases_json ?? null,
      summary_status: j.summary_status ?? null,
      backing_source: j.backing_source ?? null,
      backing_key: j.backing_key ?? null,
      backing_bpm: j.backing_bpm ?? null,
      backing_progression: [...(j.backing_progression ?? [])],
      backing_prompt: j.backing_prompt ?? null,
      backing_provider: j.backing_provider ?? null,
      backing_duration_ms: j.backing_duration_ms ?? null,
    }))
}

export async function insertPracticePlanCompletionRow(input: PracticePlanCompletionInsertInput): Promise<void> {
  await initDb()
  const row: PracticePlanCompletionRow = {
    id: input.id,
    completed_at: input.completed_at,
    plan_json: input.plan_json,
  }
  const i = planCompletions.findIndex((x) => x.id === row.id)
  if (i >= 0) planCompletions[i] = row
  else planCompletions.unshift(row)
  await flushPlanCompletions()
}

export async function listPracticePlanCompletions(): Promise<PracticePlanCompletionRow[]> {
  await initDb()
  seedWebSkillNodes()
  return [...planCompletions].sort((a, b) =>
    a.completed_at < b.completed_at ? 1 : a.completed_at > b.completed_at ? -1 : 0,
  )
}

export async function startActivePracticePlanRow(input: PracticePlanStartInput): Promise<void> {
  await initDb()
  const now = new Date().toISOString()
  for (let i = 0; i < practicePlans.length; i += 1) {
    const row = practicePlans[i]!
    if (row.status === 'active') practicePlans[i] = { ...row, status: 'abandoned', updated_at: now }
  }
  const row: PracticePlanRow = {
    plan_id: input.plan_id,
    status: 'active',
    current_slot_index: Math.max(0, Math.floor(input.current_slot_index ?? 0)),
    plan_json: input.plan_json,
    slot_results_json: input.slot_results_json ?? '[]',
    adaptation_log: input.adaptation_log ?? '[]',
    session_id: input.session_id ?? null,
    started_at: input.started_at ?? now,
    updated_at: now,
  }
  const existing = practicePlans.findIndex((item) => item.plan_id === row.plan_id)
  if (existing >= 0) practicePlans[existing] = row
  else practicePlans.unshift(row)
  await flushPracticePlans()
}

export async function getActivePracticePlanRow(): Promise<PracticePlanRow | null> {
  await initDb()
  const row = [...practicePlans]
    .filter((item) => item.status === 'active')
    .sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0))[0]
  return row ? { ...row } : null
}

export async function updatePracticePlanRowState(
  planId: string,
  update: PracticePlanStateUpdate,
): Promise<void> {
  await initDb()
  const index = practicePlans.findIndex((row) => row.plan_id === planId)
  if (index < 0) return
  const row = practicePlans[index]!
  practicePlans[index] = {
    ...row,
    ...(update.plan_json !== undefined ? { plan_json: update.plan_json } : {}),
    ...(update.current_slot_index !== undefined
      ? { current_slot_index: Math.max(0, Math.floor(update.current_slot_index)) }
      : {}),
    ...(update.slot_results_json !== undefined ? { slot_results_json: update.slot_results_json } : {}),
    ...(update.adaptation_log !== undefined ? { adaptation_log: update.adaptation_log } : {}),
    ...(update.session_id !== undefined ? { session_id: update.session_id } : {}),
    updated_at: update.updated_at ?? new Date().toISOString(),
  }
  await flushPracticePlans()
}

export async function markPracticePlanStatus(
  planId: string,
  status: PracticePlanStatus,
): Promise<void> {
  await initDb()
  const index = practicePlans.findIndex((row) => row.plan_id === planId)
  if (index < 0) return
  practicePlans[index] = { ...practicePlans[index]!, status, updated_at: new Date().toISOString() }
  await flushPracticePlans()
}

export async function clearPracticePlans(): Promise<void> {
  await initDb()
  practicePlans.length = 0
  await flushPracticePlans()
}

export async function buildJournalExportText(): Promise<string> {
  const [sessions, lickRows, jams, skills] = await Promise.all([
    listSessionsJournal(),
    getLicks(),
    listJamSnapshots(),
    getAllSkillNodes(),
  ])
  return formatJournalPlainText({
    exportedAt: new Date().toISOString(),
    sessions,
    licks: lickRows,
    jams,
    skills,
  })
}

export async function clearAllPracticeData(): Promise<void> {
  seedWebSkillNodes()
  sessionLog.length = 0
  sessionSongLog.length = 0
  licks.length = 0
  lessonCatalog.length = 0
  jamSnapshots.length = 0
  planCompletions.length = 0
  practicePlans.length = 0
  userFeedback.length = 0
  analyticsEvents.length = 0
  appliedSessions.length = 0
  for (const n of DEFAULT_SKILL_NODES) {
    skillNodes.set(n.id, defaultSkillRow(n))
  }
  await idbClearPracticeStores(getHarmoniqIdbHandle())
  await flushSkillNodes()
}

export async function insertLickRow(input: LickInsertInput): Promise<void> {
  const row: LickRow = {
    id: input.id,
    song_title: input.song_title,
    artist: input.artist,
    key: input.key,
    scale: input.scale,
    position: input.position,
    tab_gp5_base64: input.tab_gp5_base64,
    audio_segment_path: input.audio_segment_path,
    stems_json: input.stems_json,
    coach_oneliner: input.coach_oneliner,
    technique_tags: input.technique_tags ?? [],
    user_annotations: input.user_annotations ?? [],
    date_saved: input.date_saved,
  }
  const i = licks.findIndex((x) => x.id === row.id)
  if (i >= 0) licks[i] = row
  else licks.push(row)
  await flushLicks()
}

export async function getLicks(): Promise<LickRow[]> {
  return [...licks].sort((a, b) => (a.date_saved < b.date_saved ? 1 : -1))
}

export async function getLickById(id: string): Promise<LickRow | null> {
  seedWebSkillNodes()
  return licks.find((x) => x.id === id) ?? null
}

export async function deleteLickById(id: string): Promise<void> {
  seedWebSkillNodes()
  const i = licks.findIndex((x) => x.id === id)
  if (i < 0) return
  licks.splice(i, 1)
  await flushLicks()
}

export async function upsertLessonFromAnalysis(lesson: LessonJSON): Promise<void> {
  const id = typeof lesson.job_id === 'string' ? lesson.job_id.trim() : ''
  if (!id || id.startsWith('lick-')) return
  await initDb()
  seedWebSkillNodes()
  const sectionCount = Array.isArray(lesson.sections) ? lesson.sections.length : 0
  const now = new Date().toISOString()

  // Re-analysing the same song produces a new job_id — replace the old row
  // instead of keeping a duplicate library entry.
  const incoming = {
    source_url: lesson.source_url,
    song_title: lesson.song_title,
    artist: lesson.artist,
  }
  for (let j = lessonCatalog.length - 1; j >= 0; j -= 1) {
    const existing = lessonCatalog[j]!
    if (existing.job_id !== id && lessonShouldReplace(lessonRowFields(existing), incoming)) {
      lessonCatalog.splice(j, 1)
    }
  }

  const i = lessonCatalog.findIndex((x) => x.job_id === id)
  const row: LessonPersistRow = {
    job_id: id,
    lesson_json: JSON.stringify(lesson),
    song_title: typeof lesson.song_title === 'string' ? lesson.song_title : null,
    artist: typeof lesson.artist === 'string' ? lesson.artist : null,
    analyzed_at: i >= 0 ? lessonCatalog[i]!.analyzed_at : now,
    section_count: sectionCount,
  }
  if (i >= 0) lessonCatalog[i] = row
  else lessonCatalog.push(row)
  await flushLessons()
}

export async function listLessonsJournal(): Promise<LessonListRow[]> {
  await initDb()
  seedWebSkillNodes()
  return [...lessonCatalog]
    .sort((a, b) => (a.analyzed_at < b.analyzed_at ? 1 : a.analyzed_at > b.analyzed_at ? -1 : 0))
    .map(({ job_id, song_title, artist, analyzed_at, section_count }) => ({
      job_id,
      song_title,
      artist,
      analyzed_at,
      section_count,
    }))
}

export async function getLessonByJobId(jobId: string): Promise<LessonJSON | null> {
  await initDb()
  seedWebSkillNodes()
  const row = lessonCatalog.find((x) => x.job_id === jobId)
  if (!row) return null
  try {
    return JSON.parse(row.lesson_json) as LessonJSON
  } catch {
    return null
  }
}

export async function deleteLessonByJobId(jobId: string): Promise<void> {
  await initDb()
  seedWebSkillNodes()
  const i = lessonCatalog.findIndex((x) => x.job_id === jobId)
  if (i < 0) return
  lessonCatalog.splice(i, 1)
  await flushLessons()
}

/** Commit 75: mirror native ghost lookup against in-memory session log + IDB. */
export async function getLatestGhostReference(jobId: string, sectionIndex: number): Promise<GhostReferenceRow | null> {
  await initDb()
  seedWebSkillNodes()
  const jid = jobId.trim()
  if (!jid) return null
  const hits = sessionLog.filter(
    (s) =>
      (s.job_id ?? '').trim() === jid &&
      typeof s.section_index === 'number' &&
      s.section_index === sectionIndex &&
      s.is_ghost_reference === true,
  )
  if (hits.length === 0) return null
  hits.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  const top = hits[0]
  if (!top) return null
  return {
    id: top.id,
    date: top.date,
    waveform_user_path: top.waveform_user_path ?? null,
    ghost_anchor_sec:
      typeof top.ghost_anchor_sec === 'number' && Number.isFinite(top.ghost_anchor_sec)
        ? top.ghost_anchor_sec
        : null,
    ghost_audio_base64: top.ghost_audio_base64 ?? null,
    ghost_recording_mime: top.ghost_recording_mime ?? null,
  }
}

/** After `initDb`, restore last `LessonJSON` from IDB if store is still empty (web reload). */
export async function hydrateWebLessonStore(): Promise<void> {
  const lesson = await idbReadLessonCache(getHarmoniqIdbHandle())
  if (!lesson) return
  const { useLessonStore } = await import('@/src/stores/lessonStore')
  if (useLessonStore.getState().lesson != null) return
  useLessonStore.setState({ lesson, status: 'complete', error: null })
}

function newFeedbackId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

/** Commit 159: upsert by (job_id, feedback_type, event_index). */
export async function upsertUserFeedback(input: UserFeedbackInsertInput): Promise<UserFeedbackRow> {
  await initDb()
  seedWebSkillNodes()
  const row: UserFeedbackRow = {
    id: input.id ?? newFeedbackId(),
    job_id: input.job_id,
    song_id: input.song_id,
    user_id: input.user_id,
    timestamp: input.timestamp ?? new Date().toISOString(),
    feedback_type: input.feedback_type,
    event_index: input.event_index,
    original_value: input.original_value,
    corrected_value: input.corrected_value,
    reason: input.reason,
  }
  const i = userFeedback.findIndex(
    (x) =>
      x.job_id === row.job_id &&
      x.feedback_type === row.feedback_type &&
      x.event_index === row.event_index,
  )
  if (i >= 0) userFeedback[i] = row
  else userFeedback.push(row)
  await flushFeedback()
  return row
}

export async function listUserFeedback(): Promise<UserFeedbackRow[]> {
  await initDb()
  seedWebSkillNodes()
  return [...userFeedback].sort((a, b) => {
    if (a.timestamp !== b.timestamp) return a.timestamp < b.timestamp ? 1 : -1
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0
  })
}

export async function listUserFeedbackForJob(jobId: string): Promise<UserFeedbackRow[]> {
  await initDb()
  seedWebSkillNodes()
  const jid = jobId.trim()
  if (!jid) return []
  return userFeedback
    .filter((row) => row.job_id === jid)
    .sort((a, b) => {
      if (a.timestamp !== b.timestamp) return a.timestamp < b.timestamp ? 1 : -1
      return a.id < b.id ? 1 : a.id > b.id ? -1 : 0
    })
}

export async function deleteUserFeedback(id: string): Promise<void> {
  await initDb()
  seedWebSkillNodes()
  const i = userFeedback.findIndex((row) => row.id === id)
  if (i < 0) return
  userFeedback.splice(i, 1)
  await flushFeedback()
}

export async function getUserFeedbackStats(): Promise<UserFeedbackStats> {
  return buildFeedbackStats(await listUserFeedback())
}

/** Commit 161: upsert analytics rows by id and mirror them to IndexedDB. */
export async function insertAnalyticsEvents(rows: AnalyticsEventRow[]): Promise<void> {
  if (rows.length === 0) return
  await initDb()
  seedWebSkillNodes()
  for (const row of rows) {
    const index = analyticsEvents.findIndex((existing) => existing.id === row.id)
    const clone: AnalyticsEventRow = { ...row }
    if (index >= 0) analyticsEvents[index] = clone
    else analyticsEvents.push(clone)
  }
  analyticsEvents.splice(0, analyticsEvents.length, ...sortAnalyticsEvents(analyticsEvents))
  await flushAnalytics()
}

/** Commit 161: newest-first analytics rows for metrics + export. */
export async function listAnalyticsEvents(): Promise<AnalyticsEventRow[]> {
  await initDb()
  seedWebSkillNodes()
  return sortAnalyticsEvents(analyticsEvents)
}
