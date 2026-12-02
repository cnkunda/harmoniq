/**
 * Pure correction helpers extracted from `app/session/study.tsx` (Commit 23).
 */
import type { ChordTimeline, SoloNote } from '@/src/types'

export type ChordCorrectionLike = { eventIndex: number; correctedChord: string }

export type CorrectableChordEvent = {
  timestamp: number
  chord: string
  confidence?: number
}

export function applyChordCorrectionsToEvents(
  rawEvents: ReadonlyArray<CorrectableChordEvent> | null | undefined,
  corrections: { chordCorrections?: ReadonlyArray<ChordCorrectionLike> } | null | undefined,
): Array<{ timestamp: number; chord: string; confidence: number }> {
  if (!rawEvents?.length) return []
  const normalized = rawEvents.map((e) => ({
    timestamp: e.timestamp,
    chord: e.chord,
    confidence: e.confidence ?? 0,
  }))
  if (!corrections?.chordCorrections?.length) return normalized
  return normalized.map((ev, idx) => {
    const c = corrections.chordCorrections!.find((cc) => cc.eventIndex === idx)
    return c ? { ...ev, chord: c.correctedChord, confidence: 1.0 } : ev
  })
}

/** Find the chord event index that a bar tap should correct (0 when none match). */
export function resolveChordEventIndex(
  barIdx: number,
  barTimestamps: ReadonlyArray<number> | null | undefined,
  correctedChordEvents: ReadonlyArray<{ timestamp: number }> | null | undefined,
): number {
  const barTime = barTimestamps?.[barIdx] ?? 0
  const eventIdx = correctedChordEvents
    ?.slice()
    .reverse()
    .findIndex((ev) => ev.timestamp <= barTime)
  return eventIdx != null && eventIdx >= 0
    ? correctedChordEvents!.length - 1 - eventIdx
    : 0
}

const CORRECTED_NOTE_FIELDS = [
  'start_time',
  'duration',
  'pitch',
  'string',
  'fret',
  'technique',
] as const

export type NoteCorrection = {
  pitch?: number
  duration?: number
  start_time?: number
  string?: number
  fret?: number
  technique?: string[]
}

export function applySoloNoteCorrection(note: SoloNote, corrected: NoteCorrection): SoloNote {
  const next: SoloNote = { ...note }
  for (const field of CORRECTED_NOTE_FIELDS) {
    const value = corrected[field]
    if (value !== undefined) {
      // Each field is optional and shares the SoloNote shape.
      ;(next as unknown as Record<string, unknown>)[field] = value
    }
  }
  return next
}

export function buildPatchedChordLesson<T extends { chord_timeline?: ChordTimeline | null }>(
  lesson: T,
  patchedEvents: ReadonlyArray<CorrectableChordEvent & { confidence: number }>,
): T {
  return {
    ...lesson,
    chord_timeline: {
      events: patchedEvents as ChordTimeline['events'],
      metadata: lesson.chord_timeline?.metadata ?? null,
    },
  } as T
}

type LessonWithSolo = {
  solo_notes?: { notes: SoloNote[] } | null
  sections?: ReadonlyArray<unknown> | null
}

export function patchLessonSoloNotes<T extends LessonWithSolo>(
  lesson: T,
  sectionIndex: number,
  noteIndex: number,
  original: { start_time: number; pitch: number },
  corrected: NoteCorrection,
): T {
  const globalNotes = lesson.solo_notes?.notes ?? []
  const patchedGlobal = globalNotes.map((n, i) =>
    i === noteIndex ? applySoloNoteCorrection(n, corrected) : n,
  )
  const sections = lesson.sections as Array<Record<string, unknown>> | null | undefined
  const section = sections?.[sectionIndex] as
    | { solo_notes?: { notes: SoloNote[] } }
    | undefined
  const patchedSection = (section?.solo_notes?.notes ?? []).map((n) =>
    Math.abs(n.start_time - original.start_time) < 1e-4 && n.pitch === original.pitch
      ? applySoloNoteCorrection(n, corrected)
      : n,
  )
  return {
    ...lesson,
    solo_notes: { notes: patchedGlobal },
    sections: sections?.map((sec, i) =>
      i === sectionIndex ? { ...sec, solo_notes: { notes: patchedSection } } : sec,
    ),
  } as T
}
