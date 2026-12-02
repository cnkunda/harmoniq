import { describe, expect, it } from 'vitest'

import {
  buildChordExtensions,
  buildChordNotes,
  buildChordPcSet,
  buildChordPosSet,
  resolveChordFullName,
} from '@/src/music/fretboardChordDisplay'

const C_MAJOR_CELLS = [
  { string: 1, fret: 0, interval: 0 },
  { string: 2, fret: 1, interval: 4 },
  { string: 3, fret: 0, interval: 7 },
]

describe('fretboardChordDisplay', () => {
  it('builds note names from chord intervals', () => {
    expect(buildChordNotes('C:maj', C_MAJOR_CELLS)).toEqual(['C', 'E', 'G'])
  })

  it('returns empty note lists for no chord or no cells', () => {
    expect(buildChordNotes(null, C_MAJOR_CELLS)).toEqual([])
    expect(buildChordNotes('N', C_MAJOR_CELLS)).toEqual([])
    expect(buildChordNotes('C:maj', [])).toEqual([])
  })

  it('resolves full quality names', () => {
    expect(resolveChordFullName('C:maj7')).toBe('Major 7th')
    expect(resolveChordFullName('C:min')).toBe('Minor')
    expect(resolveChordFullName('N')).toBeNull()
  })

  it('builds extension labels from the parsed root and quality', () => {
    expect(buildChordExtensions('C:7')).toEqual(['C9', 'C13', 'C7sus4', 'C7#9', 'C7b9'])
    expect(buildChordExtensions('N')).toEqual([])
  })

  it('builds pitch-class and string-fret sets', () => {
    expect([...buildChordPcSet('C:maj', C_MAJOR_CELLS)].sort((a, b) => a - b)).toEqual([0, 4, 7])
    expect(buildChordPosSet(C_MAJOR_CELLS)).toEqual(new Set(['1-0', '2-1', '3-0']))
    expect(buildChordPcSet(null, C_MAJOR_CELLS).size).toBe(0)
    expect(buildChordPosSet([]).size).toBe(0)
  })
})
