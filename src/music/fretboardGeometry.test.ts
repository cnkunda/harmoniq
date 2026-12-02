import { describe, expect, it } from 'vitest'

import { colors } from '@/src/constants/colors'
import { DISPLAY_FRETS, OPEN_MIDI_BY_ROW } from '@/src/music/fretboardCell'
import {
  BOARD_H,
  BOARD_T,
  FRET_CELL_W,
  MARGIN_L,
  MARGIN_R,
  OPEN_STRING_NOTE_LETTERS,
  SVG_W,
  flashPeakColorForMidi,
  fretCenterX,
  fretInlayKind,
  fretWireX,
  overlayLabelForCell,
  scaleHighlightActive,
  stringLineThicknessPx,
  stringY,
} from '@/src/music/fretboardGeometry'

describe('fretboardGeometry', () => {
  it('derives a board width from the 24-fret display span', () => {
    expect(SVG_W).toBe(MARGIN_L + MARGIN_R + DISPLAY_FRETS * FRET_CELL_W)
    expect(SVG_W).toBeGreaterThan(900)
  })

  it('places strings symmetrically around the board centre', () => {
    expect(stringY(0)).toBe(BOARD_T + BOARD_H / 12)
    expect(stringY(5)).toBe(BOARD_T + (BOARD_H * 11) / 12)
  })

  it('mirrors fret centres and wires between hands', () => {
    const centre = (MARGIN_L + SVG_W - MARGIN_R) / 2
    expect(fretCenterX(3, 'right') + fretCenterX(3, 'left')).toBeCloseTo(centre * 2)
    expect(fretWireX(3, 'right')).toBeGreaterThan(fretCenterX(3, 'right'))
    expect(fretWireX(3, 'left')).toBeLessThan(fretCenterX(3, 'left'))
  })

  it('identifies single and double inlay positions', () => {
    expect(fretInlayKind(12, 0)).toBe('doubleUpper')
    expect(fretInlayKind(12, 5)).toBe('doubleLower')
    expect(fretInlayKind(12, 2)).toBeNull()
    expect(fretInlayKind(5, 2)).toBe('single')
    expect(fretInlayKind(5, 1)).toBeNull()
  })

  it('scales string thickness with the row index', () => {
    expect(stringLineThicknessPx(0)).toBe(1)
    expect(stringLineThicknessPx(5)).toBeCloseTo(2.9)
  })

  it('resolves scale highlight membership by pitch class', () => {
    expect(scaleHighlightActive([0, 2, 4], 0, 0)).toBe(true)
    expect(scaleHighlightActive([0, 2, 4], 0, 1)).toBe(false)
    expect(scaleHighlightActive(null, 0, 0)).toBe(false)
  })

  it('maps overlay labels for note names and scale degrees', () => {
    expect(overlayLabelForCell('off', 64, 4)).toBeNull()
    expect(overlayLabelForCell('note_names', 64, 4)).toBe('E')
    expect(overlayLabelForCell('scale_degrees', 64, 4)).toBe('1')
    expect(overlayLabelForCell('scale_degrees', 64, null)).toBeNull()
  })

  it('returns a token colour for missing MIDI and hsl for real MIDI', () => {
    expect(flashPeakColorForMidi(null)).toBe(colors.cream)
    expect(flashPeakColorForMidi(64).startsWith('hsl(')).toBe(true)
  })

  it('labels open strings high to low', () => {
    expect(OPEN_STRING_NOTE_LETTERS).toEqual(['E', 'B', 'G', 'D', 'A', 'E'])
    expect(OPEN_STRING_NOTE_LETTERS).toHaveLength(OPEN_MIDI_BY_ROW.length)
  })
})
