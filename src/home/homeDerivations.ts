/**
 * Pure home-screen derivations extracted from `app/(tabs)/index.tsx` (Commit 23).
 */
import type { HomeSuggestion, LessonListRow, SessionJournalRow } from '@/src/db/types'
import { buildSongPickerSources } from '@/src/home/songPickerItems'

export function getGreeting(now: Date = new Date()): string {
  const h = now.getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export function relativeDateLabel(input: unknown, now: Date = new Date()): string {
  const d =
    input instanceof Date
      ? input
      : typeof input === 'string' || typeof input === 'number'
        ? new Date(input)
        : new Date()
  if (Number.isNaN(d.getTime())) return 'Today'

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startOfDate = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const dayMs = 24 * 60 * 60 * 1000
  const days = Math.floor((startOfToday.getTime() - startOfDate.getTime()) / dayMs)

  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function computeValidPlanSlotIndex(args: {
  practicePlan: { slots?: ReadonlyArray<{ lesson_ref?: string | null; title?: string | null }> } | null
  currentPlan: { slots?: ReadonlyArray<{ lesson_ref?: string | null; title?: string | null }> } | null
  planSlotIndex: number
}): number {
  const { practicePlan, currentPlan, planSlotIndex } = args
  if (!practicePlan?.slots?.length || !currentPlan?.slots?.length) return 0
  if (currentPlan.slots.length !== practicePlan.slots.length) return 0
  const a = currentPlan.slots[0]?.lesson_ref ?? currentPlan.slots[0]?.title ?? ''
  const b = practicePlan.slots[0]?.lesson_ref ?? practicePlan.slots[0]?.title ?? ''
  if (a !== b) return 0
  return Math.min(planSlotIndex, currentPlan.slots.length - 1)
}

export type SongPickerRow = { jobId: string; title: string; meta: string; rightMeta: string }

export function buildSongPickerRows(args: {
  lessons: readonly LessonListRow[]
  sessions: readonly SessionJournalRow[]
  suggestion: HomeSuggestion | null
  now?: Date
}): SongPickerRow[] {
  const { lessons, sessions, suggestion, now } = args
  const suggestedTitle =
    suggestion && suggestion.kind !== 'cold_start' && suggestion.kind !== 'library_saved'
      ? suggestion.song.song_title ?? null
      : null
  return buildSongPickerSources({ lessons, sessions, suggestedTitle }).map((song) => {
    const sectionLabel = `${song.sectionCount} section${song.sectionCount === 1 ? '' : 's'}`
    return {
      jobId: song.jobId,
      title: song.title,
      meta: song.lastPlayedDate
        ? `Last played ${relativeDateLabel(song.lastPlayedDate, now)}${song.accuracy != null ? ` · ${Math.round(song.accuracy * 100)}%` : ''}`
        : `${sectionLabel} · Not practiced yet`,
      rightMeta: sectionLabel,
    }
  })
}

export function buildSongFocusHint(suggestion: HomeSuggestion | null): string | null {
  if (!suggestion || suggestion.kind === 'cold_start' || suggestion.kind === 'library_saved') return null
  if (suggestion.kind === 'ready') {
    const label = suggestion.node.label?.trim() || suggestion.node.id.replace(/_/g, ' ')
    return `Suggested focus: ${label}`
  }
  return suggestion.song.section_label?.trim()
    ? `Continue with ${suggestion.song.section_label.trim()}`
    : 'Continue where you left off.'
}

export type RecentItem = { id: string; jobId: string; title: string; focus: string; dateLabel: string }

export function buildRecentItems(
  lessons: readonly LessonListRow[],
  now: Date = new Date(),
): RecentItem[] {
  const out: RecentItem[] = []
  const sortedLessons = [...lessons].sort((a, b) => {
    const dateA = new Date(a.analyzed_at).getTime()
    const dateB = new Date(b.analyzed_at).getTime()
    return dateB - dateA
  })
  for (const lessonRow of sortedLessons.slice(0, 3)) {
    if (!lessonRow.song_title?.trim()) continue
    out.push({
      id: lessonRow.job_id,
      jobId: lessonRow.job_id,
      title: lessonRow.song_title,
      focus: lessonRow.artist?.trim()
        ? `${lessonRow.artist} · ${lessonRow.section_count} section${lessonRow.section_count !== 1 ? 's' : ''}`
        : `${lessonRow.section_count} section${lessonRow.section_count !== 1 ? 's' : ''}`,
      dateLabel: relativeDateLabel(lessonRow.analyzed_at, now),
    })
  }
  return out
}

export function resolveRecommendedMinutes(
  practicePlan: { total_duration_seconds?: number | null } | null,
): number {
  if (practicePlan?.total_duration_seconds) {
    return Math.max(1, Math.round(practicePlan.total_duration_seconds / 60))
  }
  return 15
}

export function shouldShowPracticeModeTabs(
  suggestion: HomeSuggestion | null,
  lessonsCount: number,
): boolean {
  return suggestion != null && (suggestion.kind !== 'cold_start' || lessonsCount > 0)
}
