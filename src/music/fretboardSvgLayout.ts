/**
 * Pure SVG layout math extracted from `FretboardDiagram` (Commit 23).
 */
import { fretCellSpan } from '@/src/music/diagramMirror'
import { NUM_FRETS } from '@/src/music/fretboardCell'
import {
  BASE_SVG_W,
  BOARD_H,
  FRETBOARD_X_LAYOUT,
  SVG_H,
  SVG_W,
  stringY,
} from '@/src/music/fretboardGeometry'
import type { GuitarHand } from '@/src/preferences/guitarHand'

export type SvgSize = { w: number; h: number }

export type SvgCell = {
  stringIdx: number
  fret: number
  sx: number
  sy: number
  ex: number
  ey: number
}

/**
 * Render at the natural width for DISPLAY_FRETS so the board scrolls instead of
 * squashing when the container is narrower.
 */
export function computeSvgSize(width: number): SvgSize {
  const renderW = (width * SVG_W) / BASE_SVG_W
  return { w: renderW, h: (width * SVG_H) / BASE_SVG_W }
}

export function buildSvgCells(hand: GuitarHand): SvgCell[] {
  const cells: SvgCell[] = []
  for (let si = 0; si < 6; si++) {
    for (let f = 0; f <= NUM_FRETS; f++) {
      const span = fretCellSpan(f, hand, FRETBOARD_X_LAYOUT)
      cells.push({
        stringIdx: si,
        fret: f,
        sx: span.start,
        sy: stringY(si) - BOARD_H / 12,
        ex: span.end,
        ey: stringY(si) + BOARD_H / 12,
      })
    }
  }
  return cells
}
