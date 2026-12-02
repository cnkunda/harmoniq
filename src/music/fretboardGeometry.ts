/**
 * Pure geometry and label helpers extracted from `FretboardDiagram` (Commit 23).
 * No React or platform imports so these can be unit-tested in Node.
 */
import { colors } from '@/src/constants/colors'
import {
  fretCellCenterX,
  fretWireX as mirroredFretWireX,
  type FretboardXLayout,
} from '@/src/music/diagramMirror'
import { DISPLAY_FRETS, OPEN_MIDI_BY_ROW } from '@/src/music/fretboardCell'
import { pitchClassLabelFromMidi } from '@/src/music/noteNames'
import type { GuitarHand } from '@/src/preferences/guitarHand'
import type { FretboardOverlayMode } from '@/src/utils/fretboardShareState'

// SVG layout constants. BASE_SVG_W is the historical 12-fret width; the board
// grows proportionally with DISPLAY_FRETS so per-fret width stays constant.
export const BASE_SVG_W = 900
export const SVG_H = 260
export const MARGIN_L = 44
export const MARGIN_R = 12
export const BOARD_T = 36
export const BOARD_B = 234
export const BOARD_H = BOARD_B - BOARD_T
export const NUT_W = 8
export const FRET_CELL_W = (BASE_SVG_W - MARGIN_L - MARGIN_R) / 12
export const SVG_W = MARGIN_L + MARGIN_R + DISPLAY_FRETS * FRET_CELL_W

/** Commit 168: hand-aware horizontal geometry. */
export const FRETBOARD_X_LAYOUT: FretboardXLayout = {
  boardLeft: MARGIN_L,
  boardRight: SVG_W - MARGIN_R,
  nutWidth: NUT_W,
  fretCount: DISPLAY_FRETS,
}

export const SCALE_DEGREE_LABELS: Record<number, string> = {
  0: '1', 1: 'b2', 2: '2', 3: 'b3', 4: '3', 5: '4',
  6: 'b5', 7: '5', 8: '#5', 9: '6', 10: 'b7', 11: '7',
}

export const SINGLE_INLAY_FRETS = new Set([3, 5, 7, 9, 15, 17, 19, 21])
export const DOUBLE_INLAY_FRETS = new Set([12, 24])

export function stringY(i: number): number {
  return BOARD_T + BOARD_H * (i + 0.5) / 6
}

export function fretCenterX(f: number, hand: GuitarHand): number {
  return fretCellCenterX(f, hand, FRETBOARD_X_LAYOUT)
}

export function fretWireX(f: number, hand: GuitarHand): number {
  return mirroredFretWireX(f, hand, FRETBOARD_X_LAYOUT)
}

export function fretInlayKind(
  fret: number,
  stringIdx: number,
): 'single' | 'doubleUpper' | 'doubleLower' | null {
  if (DOUBLE_INLAY_FRETS.has(fret)) {
    if (stringIdx === 0) return 'doubleUpper'
    if (stringIdx === 5) return 'doubleLower'
    return null
  }
  if (SINGLE_INLAY_FRETS.has(fret) && stringIdx === 2) return 'single'
  return null
}

export function stringLineThicknessPx(stringIdx: number): number {
  return 1 + stringIdx * 0.38
}

export function flashPeakColorForMidi(midi: number | null): string {
  if (midi == null || !Number.isFinite(midi)) return colors.cream
  const pc = ((Math.round(midi) % 12) + 12) % 12
  const hue = 26 + pc * 2.2
  return `hsl(${hue}, 76%, 76%)`
}

export function scaleHighlightActive(
  scalePitchClasses: readonly number[] | null | undefined,
  stringIdx: number,
  fret: number,
): boolean {
  if (!scalePitchClasses || scalePitchClasses.length === 0) return false
  const midi = OPEN_MIDI_BY_ROW[stringIdx]! + fret
  const pc = ((midi % 12) + 12) % 12
  return scalePitchClasses.includes(pc)
}

export function overlayLabelForCell(
  overlayMode: FretboardOverlayMode,
  midi: number,
  degreeRootPitchClass: number | null,
): string | null {
  if (overlayMode === 'off') return null
  if (overlayMode === 'note_names') return pitchClassLabelFromMidi(midi)
  if (degreeRootPitchClass == null) return null
  const pc = ((Math.round(midi) % 12) + 12) % 12
  const iv = (pc - degreeRootPitchClass + 12) % 12
  return SCALE_DEGREE_LABELS[iv] ?? null
}

export const OPEN_STRING_NOTE_LETTERS = OPEN_MIDI_BY_ROW.map((midi) => pitchClassLabelFromMidi(midi))
