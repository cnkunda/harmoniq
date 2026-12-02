import { describe, expect, it } from 'vitest'

import { formatChordDisplay } from '@/src/music/chordVoicing'
import {
  buildStudyBars,
  deriveProgressionLabels,
  resolveCurrentChordVoicing,
  resolvePositionLabel,
  resolveStudyTabVariant,
  resolveTranscriptionWarning,
  toLyricWords,
} from '@/src/session/studyDerivations'

describe('studyDerivations', () => {
  it('parses lyric words and drops malformed entries', () => {
    expect(toLyricWords([
      { word: 'hello', time_seconds: 0.5 },
      { word: 'world', time_seconds: '2.5' },
      { word: '', time_seconds: 1 },
      { word: 'bad', time_seconds: 'nope' },
      null,
    ])).toEqual([
      { word: 'hello', timeSec: 0.5 },
      { word: 'world', timeSec: 2.5 },
    ])
  })

  it('builds per-bar chord/lyric rows', () => {
    const bars = buildStudyBars(
      {
        bar_timestamps: [0, 2],
        lyrics_aligned: [
          { word: 'hello', time_seconds: 0.5 },
          { word: 'world', time_seconds: 2.5 },
        ],
      },
      [
        { timestamp: 0, chord: 'C:maj', roman_numeral: 'I' },
        { timestamp: 2, chord: 'G:7', roman_numeral: 'V' },
      ],
    )

    expect(bars).toHaveLength(2)
    expect(bars[0]).toEqual({
      chord: formatChordDisplay('C:maj'),
      text: 'hello',
      roman: 'I',
      voicing: undefined,
    })
    expect(bars[1]).toEqual({
      chord: formatChordDisplay('G:7'),
      text: 'world',
      roman: 'V',
      voicing: undefined,
    })
  })

  it('returns no bars without timestamps or chord events', () => {
    expect(buildStudyBars({ bar_timestamps: [0] }, null)).toEqual([])
    expect(buildStudyBars(null, [{ timestamp: 0, chord: 'C:maj' }])).toEqual([])
  })

  it('derives common progression labels from roman numerals', () => {
    const labels = deriveProgressionLabels(barsWithRomans(['ii', 'V', 'I']))
    expect(labels.map((l) => l.name)).toContain('ii-V-I')
  })

  it('resolves tab variant for simpler-tab preference and confidence', () => {
    expect(resolveStudyTabVariant({
      preferSimplerTabs: true,
      transcriptionConfidence: 0.2,
      tabs: { full: true, skeleton: true },
    })).toBe('skeleton')
    expect(resolveStudyTabVariant({
      preferSimplerTabs: false,
      transcriptionConfidence: 0.2,
      tabs: { full: true, skeleton: true },
    })).toBe('full')
    expect(resolveStudyTabVariant({
      preferSimplerTabs: true,
      transcriptionConfidence: 0.9,
      tabs: { alt: true },
    })).toBe('alt')
  })

  it('resolves the transcription warning from confidence, flags, and dismissal', () => {
    expect(resolveTranscriptionWarning({
      transcriptionConfidence: 0.2,
      sectionConfidence: 1,
      hasValidationFlag: false,
      dismissed: false,
    })).toBe(true)
    expect(resolveTranscriptionWarning({
      transcriptionConfidence: 0.9,
      sectionConfidence: 1,
      hasValidationFlag: false,
      dismissed: false,
    })).toBe(false)
    expect(resolveTranscriptionWarning({
      transcriptionConfidence: 0.9,
      sectionConfidence: 1,
      hasValidationFlag: true,
      dismissed: false,
    })).toBe(true)
    expect(resolveTranscriptionWarning({
      transcriptionConfidence: 0.2,
      sectionConfidence: 1,
      hasValidationFlag: true,
      dismissed: true,
    })).toBe(false)
  })

  it('resolves the position label with a bar-scope fallback', () => {
    expect(resolvePositionLabel({}, { primary_position: 'Position 5' })).toBe('Position 5')
    expect(resolvePositionLabel({ primary_position: 'Open' }, null)).toBe('Open')
    expect(resolvePositionLabel(null, null)).toBe('Tap a note to infer position')
  })

  it('resolves the current chord voicing label', () => {
    expect(resolveCurrentChordVoicing({
      currentBar: 0,
      barTimestamps: [0, 2],
      chordEvents: [{ timestamp: 0, chord: 'C:maj', voicing_shape: 'E', voicing_position: 0 }],
    })).toBe('E-shape (open)')
    expect(resolveCurrentChordVoicing({
      currentBar: 0,
      barTimestamps: [0, 2],
      chordEvents: [{ timestamp: 0, chord: 'C:maj', voicing_shape: 'E', voicing_position: 3 }],
    })).toBe('E-shape barre III')
    expect(resolveCurrentChordVoicing({ currentBar: null, barTimestamps: [0], chordEvents: [] })).toBeNull()
  })
})

function barsWithRomans(romans: string[]) {
  return romans.map((roman) => ({ chord: '', text: '', roman }))
}
