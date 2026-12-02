/**
 * Pure web keyboard mapping extracted from `FretboardDiagram` (Commit 23).
 */
import { NUM_FRETS, OPEN_MIDI_BY_ROW } from '@/src/music/fretboardCell'

export const KEYBOARD_ROWS = ['1234567890-=', 'qwertyuiop[]', "asdfghjkl;'", 'zxcvbnm,./'] as const

export type KeyboardSelection = { string: number; fret: number; midi: number }

/**
 * Map a keyboard key (plus shift modifier) to a logical string/fret selection.
 * Returns null for keys outside the mapped rows or frets beyond the shortcut range.
 */
export function resolveKeyboardSelection(
  key: string,
  shiftKey: boolean,
): KeyboardSelection | null {
  const lower = key.toLowerCase()
  let rowIndex = -1
  let fret = -1
  for (let i = 0; i < KEYBOARD_ROWS.length; i += 1) {
    const idx = KEYBOARD_ROWS[i].indexOf(lower)
    if (idx >= 0) {
      rowIndex = i
      fret = idx
      break
    }
  }
  if (rowIndex < 0 || fret < 0 || fret > NUM_FRETS) return null
  let stringIdx = 5 - rowIndex
  if (shiftKey && rowIndex <= 1) {
    stringIdx = rowIndex === 0 ? 1 : 0
  }
  if (stringIdx < 0 || stringIdx > 5) return null
  return { string: stringIdx + 1, fret, midi: OPEN_MIDI_BY_ROW[stringIdx]! + fret }
}
