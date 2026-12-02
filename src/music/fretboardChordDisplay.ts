/**
 * Pure chord-display derivations extracted from `FretboardDiagram` (Commit 23).
 */
import { noteToPitchClass, parseChordSymbol } from '@/src/music/chordVoicing'

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export const CHORD_FULL_NAMES: Record<string, string> = {
  maj: 'Major', min: 'Minor', dim: 'Diminished', dim7: 'Diminished 7th',
  aug: 'Augmented',
  '7': 'Dominant 7th', maj7: 'Major 7th', min7: 'Minor 7th',
  '7sus4': '7th Sus 4', sus4: 'Sus 4', sus2: 'Sus 2',
  '6': 'Major 6th', min6: 'Minor 6th',
  '9': 'Dominant 9th', maj9: 'Major 9th', min9: 'Minor 9th',
  '7b9': '7th ♭9', '7#9': '7th ♯9', '7b5': '7th ♭5', '7#5': '7th ♯5',
  alt7: 'Altered 7th',
  '11': 'Dominant 11th', '13': 'Dominant 13th',
}

export const EXTENSIONS: Record<string, string[]> = {
  maj: ['7', 'maj7', '6', '9', 'maj9'],
  min: ['m7', 'm9', 'm11', 'm13', 'mM7'],
  dim: ['dim7', 'm7b5'],
  dim7: ['m7b5'],
  aug: ['aug7', 'maj7#5'],
  '7': ['9', '13', '7sus4', '7#9', '7b9'],
  maj7: ['9', '13', 'maj9', '#11'],
  min7: ['m9', 'm11', 'm13'],
  '7sus4': ['9sus4', '13sus4'],
  sus4: ['7sus4', '9sus4'],
  sus2: ['7sus2', '9sus2'],
  '6': ['7', 'maj7', '9'],
  min6: ['m7', 'm9'],
  '9': ['13', '7#9', '7b9'],
  '7b9': ['13', '7#9', 'alt7'],
  '7#9': ['13', '7b9', 'alt7'],
  '7b5': ['9', '13'],
  '7#5': ['9', '13'],
  alt7: ['7b9', '7#9', '7b5', '7#5'],
  maj9: ['13', '#11'],
  min9: ['11', '13'],
  '11': ['13'],
  '13': ['11', '7#9', '7b9'],
}

export type ChordCell = { string: number; fret: number; interval?: number }

export function buildChordNotes(
  currentChord: string | null | undefined,
  chordCells: ReadonlyArray<ChordCell>,
): string[] {
  if (!currentChord || currentChord === 'N') return []
  const parsed = parseChordSymbol(currentChord)
  if (!parsed) return []
  const rootPc = noteToPitchClass(parsed.root)
  const intervals = [...new Set(chordCells.map((c) => c.interval))]
  return intervals
    .sort((a, b) => (a ?? 0) - (b ?? 0))
    .filter((iv) => iv != null && iv >= 0 && iv <= 12)
    .map((iv) => NOTE_NAMES[(rootPc + iv!) % 12]!)
}

export function resolveChordFullName(currentChord: string | null | undefined): string | null {
  if (!currentChord || currentChord === 'N') return null
  const parsed = parseChordSymbol(currentChord)
  if (!parsed) return null
  return CHORD_FULL_NAMES[parsed.quality] ?? parsed.quality
}

export function buildChordExtensions(currentChord: string | null | undefined): string[] {
  if (!currentChord || currentChord === 'N') return []
  const parsed = parseChordSymbol(currentChord)
  if (!parsed) return []
  const exts = EXTENSIONS[parsed.quality]
  if (!exts) return []
  return exts.map((ext) => `${parsed.root}${ext}`)
}

export function buildChordPcSet(
  currentChord: string | null | undefined,
  chordCells: ReadonlyArray<ChordCell>,
): Set<number> {
  if (!chordCells.length || !currentChord || currentChord === 'N') return new Set<number>()
  const parsed = parseChordSymbol(currentChord)
  if (!parsed) return new Set<number>()
  const rootPc = noteToPitchClass(parsed.root)
  const pcs = new Set<number>()
  for (const c of chordCells) {
    if (c.interval != null) {
      pcs.add((rootPc + (c.interval % 12)) % 12)
    }
  }
  return pcs
}

export function buildChordPosSet(chordCells: ReadonlyArray<ChordCell>): Set<string> {
  if (!chordCells.length) return new Set<string>()
  return new Set(chordCells.map((c) => `${c.string}-${c.fret}`))
}
