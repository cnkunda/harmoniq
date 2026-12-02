import { describe, expect, it } from 'vitest'

import { BOARD_H, BOARD_T, MARGIN_L, SVG_H, SVG_W, stringY } from '@/src/music/fretboardGeometry'
import { buildSvgCells, computeSvgSize } from '@/src/music/fretboardSvgLayout'

describe('fretboardSvgLayout', () => {
  it('scales the natural SVG size with the container width', () => {
    expect(computeSvgSize(900)).toEqual({ w: SVG_W, h: SVG_H })
    expect(computeSvgSize(450)).toEqual({ w: SVG_W / 2, h: SVG_H / 2 })
  })

  it('builds a tap cell for every string/fret combination', () => {
    const cells = buildSvgCells('right')
    expect(cells).toHaveLength(6 * 13)
    expect(cells[0]).toEqual({
      stringIdx: 0,
      fret: 0,
      sx: MARGIN_L,
      sy: stringY(0) - BOARD_H / 12,
      ex: MARGIN_L + 8,
      ey: stringY(0) + BOARD_H / 12,
    })
  })

  it('mirrors tap cells for left-handed play', () => {
    const right = buildSvgCells('right')[0]!
    const left = buildSvgCells('left')[0]!
    expect(left.sx).toBeGreaterThan(right.sx)
    expect(left.ex).toBeGreaterThan(right.ex)
    expect(left.sx + right.ex).toBe(left.ex + right.sx)
    expect(left.sy).toBe(right.sy)
    expect(left.ey).toBe(right.ey)
  })

  it('keeps the nut cell at the board top', () => {
    const first = buildSvgCells('right')[0]!
    expect(first.sy).toBe(BOARD_T)
  })
})
