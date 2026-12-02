import { describe, expect, it } from 'vitest'

import {
  applyChordCorrectionsToEvents,
  applySoloNoteCorrection,
  buildPatchedChordLesson,
  patchLessonSoloNotes,
  resolveChordEventIndex,
} from '@/src/session/studyCorrections'

describe('studyCorrections', () => {
  it('normalizes events and applies chord corrections by index', () => {
    const events = [
      { timestamp: 0, chord: 'C:maj' },
      { timestamp: 2, chord: 'G:7', confidence: 0.4 },
    ]
    expect(applyChordCorrectionsToEvents(events, null)).toEqual([
      { timestamp: 0, chord: 'C:maj', confidence: 0 },
      { timestamp: 2, chord: 'G:7', confidence: 0.4 },
    ])
    expect(applyChordCorrectionsToEvents(events, {
      chordCorrections: [{ eventIndex: 1, correctedChord: 'D:min' }],
    })[1]).toEqual({ timestamp: 2, chord: 'D:min', confidence: 1.0 })
    expect(applyChordCorrectionsToEvents(null, null)).toEqual([])
  })

  it('resolves the chord event index for a tapped bar', () => {
    const events = [{ timestamp: 0 }, { timestamp: 2 }, { timestamp: 4 }]
    expect(resolveChordEventIndex(0, [0, 2, 4], events)).toBe(0)
    expect(resolveChordEventIndex(1, [0, 2, 4], events)).toBe(1)
    expect(resolveChordEventIndex(2, [0, 2, 4], events)).toBe(2)
    expect(resolveChordEventIndex(0, [0, 2, 4], [])).toBe(0)
  })

  it('applies only provided note-correction fields', () => {
    const note = { start_time: 1, duration: 0.5, pitch: 60, string: 2, fret: 3 }
    expect(applySoloNoteCorrection(note, { pitch: 62, fret: 5 })).toEqual({
      start_time: 1,
      duration: 0.5,
      pitch: 62,
      string: 2,
      fret: 5,
    })
  })

  it('rebuilds the chord timeline while preserving metadata', () => {
    const lesson = {
      chord_timeline: {
        events: [{ timestamp: 0, chord: 'C:maj', confidence: 0.9 }],
        metadata: { total_events: 1 } as never,
      },
    }
    const patched = buildPatchedChordLesson(lesson, [
      { timestamp: 0, chord: 'D:min', confidence: 1 },
    ])
    expect(patched.chord_timeline?.events).toEqual([{ timestamp: 0, chord: 'D:min', confidence: 1 }])
    expect(patched.chord_timeline?.metadata).toEqual({ total_events: 1 })
  })

  it('patches the global and section solo-note lists', () => {
    const lesson = {
      solo_notes: { notes: [{ start_time: 1, duration: 0.5, pitch: 60 }] },
      sections: [{ solo_notes: { notes: [{ start_time: 1, duration: 0.5, pitch: 60 }] } }],
    }
    const patched = patchLessonSoloNotes(
      lesson,
      0,
      0,
      { start_time: 1, pitch: 60 },
      { pitch: 64 },
    )
    expect(patched.solo_notes?.notes[0]?.pitch).toBe(64)
    expect((patched.sections?.[0] as { solo_notes: { notes: Array<{ pitch: number }> } })
      .solo_notes.notes[0]?.pitch).toBe(64)
  })
})
