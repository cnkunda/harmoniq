/**
 * Pure derivations extracted from `app/session/study.tsx` (Commit 23).
 * Keeping these free of React makes the study screen's data flow testable.
 */
import { TRANSCRIPTION_CONFIDENCE_UNCERTAIN_MAX } from '@/src/db/schema'
import { formatChordDisplay } from '@/src/music/chordVoicing'
import {
  COMMON_PROGRESSIONS,
  findProgressions,
  type ProgressionLabel,
} from '@/src/music/progressionAnalysis'

export type LyricWord = { word: string; timeSec: number }

export function toLyricWords(input: unknown): LyricWord[] {
  if (!Array.isArray(input)) return []
  return input
    .map((raw) => {
      if (!raw || typeof raw !== 'object') return null
      const row = raw as Record<string, unknown>
      const word = typeof row.word === 'string' ? row.word.trim() : ''
      const t = row.time_seconds
      const timeSec = typeof t === 'number' ? t : typeof t === 'string' ? Number.parseFloat(t) : Number.NaN
      if (!word || !Number.isFinite(timeSec)) return null
      return { word, timeSec }
    })
    .filter((x): x is LyricWord => x != null)
}

export type StudyChordEvent = {
  timestamp: number
  chord: string
  roman_numeral?: string
  voicing_shape?: string
  voicing_position?: number
}

export type StudyBar = { chord: string; text: string; roman?: string; voicing?: string }

export function buildStudyBars(
  lesson: { bar_timestamps?: number[] | null; lyrics_aligned?: unknown } | null | undefined,
  chordEvents: ReadonlyArray<StudyChordEvent> | null | undefined,
): StudyBar[] {
  const timestamps = lesson?.bar_timestamps
  if (!timestamps || !chordEvents) return []
  const words = toLyricWords(lesson?.lyrics_aligned)
  return timestamps.map((barTime, i) => {
    const nextBarTime = i + 1 < timestamps.length ? timestamps[i + 1]! : Infinity
    const chordEvent = [...chordEvents]
      .reverse()
      .find((e) => e.timestamp >= barTime && e.timestamp < nextBarTime && e.chord !== 'N')
    const chord = chordEvent ? formatChordDisplay(chordEvent.chord) : ''
    const roman = chordEvent?.roman_numeral ?? undefined
    const voicing = chordEvent?.voicing_shape ?? undefined
    const barWords = words
      .filter((w) => w.timeSec >= barTime && w.timeSec < nextBarTime)
      .map((w) => w.word)
    return { chord, text: barWords.join(' '), roman, voicing }
  })
}

/** Commit B6: Compute progression labels from the roman-numeral sequence. */
export function deriveProgressionLabels(
  bars: ReadonlyArray<{ roman?: string }>,
): ProgressionLabel[] {
  const romanNumerals = bars.map((b) => b.roman ?? '?')
  const matches = findProgressions(romanNumerals, COMMON_PROGRESSIONS)
  return matches.map((m) => ({
    startBar: m.startBar,
    endBar: m.endBar,
    name: m.pattern.name,
    description: m.pattern.description,
  }))
}

export type TabVariant = 'full' | 'skeleton' | 'alt' | 'rhythm'

export function resolveStudyTabVariant(args: {
  preferSimplerTabs: boolean
  transcriptionConfidence: number | null | undefined
  tabs: { full?: unknown; skeleton?: unknown; alt?: unknown }
}): TabVariant {
  const conf = args.transcriptionConfidence
  const uncertain = typeof conf === 'number' && conf < TRANSCRIPTION_CONFIDENCE_UNCERTAIN_MAX
  if (args.preferSimplerTabs && uncertain) {
    if (args.tabs.skeleton) return 'skeleton'
    if (args.tabs.alt) return 'alt'
    return args.tabs.full ? 'full' : 'skeleton'
  }
  return args.tabs.full ? 'full' : args.tabs.skeleton ? 'skeleton' : args.tabs.alt ? 'alt' : 'full'
}

export function resolveTranscriptionWarning(args: {
  transcriptionConfidence: number | null | undefined
  sectionConfidence: number
  hasValidationFlag: boolean
  dismissed: boolean
}): boolean {
  const isLowConfidence =
    (typeof args.transcriptionConfidence === 'number'
      && args.transcriptionConfidence < TRANSCRIPTION_CONFIDENCE_UNCERTAIN_MAX)
    || args.sectionConfidence < TRANSCRIPTION_CONFIDENCE_UNCERTAIN_MAX
  return !args.dismissed && (isLowConfidence || args.hasValidationFlag)
}

export function resolvePositionLabel(
  section: Record<string, unknown> | null | undefined,
  barScope: { primary_position?: string | null } | null | undefined,
): string {
  return barScope?.primary_position
    ?? (typeof section?.primary_position === 'string'
      ? section.primary_position
      : 'Tap a note to infer position')
}

export function resolveCurrentChordVoicing(args: {
  currentBar: number | null
  chordEvents: ReadonlyArray<StudyChordEvent> | null | undefined
  barTimestamps: number[] | null | undefined
}): string | null {
  const { currentBar, chordEvents, barTimestamps } = args
  if (currentBar == null || !chordEvents || !barTimestamps) return null
  const barTime = barTimestamps[currentBar]
  if (barTime == null) return null
  const nextBarTime = currentBar + 1 < barTimestamps.length ? barTimestamps[currentBar + 1]! : Infinity
  const chordEvent = [...chordEvents]
    .reverse()
    .find((e) => e.timestamp >= barTime && e.timestamp < nextBarTime && e.chord !== 'N')
  if (!chordEvent?.voicing_shape) return null
  const pos = chordEvent.voicing_position
  if (pos && pos > 0) {
    const romanNumerals = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']
    const roman = romanNumerals[pos] ?? String(pos)
    return `${chordEvent.voicing_shape}-shape barre ${roman}`
  }
  return `${chordEvent.voicing_shape}-shape (open)`
}
