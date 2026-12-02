import { Circle, Line, Rect as SvgRect, Text as SvgText } from 'react-native-svg'

import { colors } from '@/src/constants/colors'
import { fretCellSpan } from '@/src/music/diagramMirror'
import { DISPLAY_FRETS } from '@/src/music/fretboardCell'
import {
  BOARD_B,
  BOARD_H,
  BOARD_T,
  FRETBOARD_X_LAYOUT,
  MARGIN_L,
  MARGIN_R,
  NUT_W,
  OPEN_STRING_NOTE_LETTERS,
  SVG_W,
  fretCenterX,
  fretInlayKind,
  fretWireX,
  stringLineThicknessPx,
  stringY,
} from '@/src/music/fretboardGeometry'
import type { GuitarHand } from '@/src/preferences/guitarHand'

export function FretboardSvgBoard({ hand }: { hand: GuitarHand }) {
  return (
    <>
      {/* Fret numbers (O for nut, 1-24 for frets) */}
      <SvgText
        x={fretCenterX(0, hand)}
        y={26}
        textAnchor="middle"
        fill={colors.muted.brown}
        fontSize={9}
        fontFamily="JetBrainsMono-Regular"
      >
        O
      </SvgText>
      {Array.from({ length: DISPLAY_FRETS }).map((_, i) => (
        <SvgText
          key={`fn-${i}`}
          x={fretCenterX(i + 1, hand)}
          y={26}
          textAnchor="middle"
          fill={colors.muted.brown}
          fontSize={9}
          fontFamily="JetBrainsMono-Regular"
        >
          {i + 1}
        </SvgText>
      ))}

      {/* Open string labels */}
      {OPEN_STRING_NOTE_LETTERS.map((label, i) => (
        <SvgText
          key={`os-${i}`}
          x={hand === 'left' ? FRETBOARD_X_LAYOUT.boardRight + 6 : MARGIN_L - 6}
          y={stringY(i) + 4}
          textAnchor={hand === 'left' ? 'start' : 'end'}
          fill={colors.amber.accent}
          fontSize={11}
          fontWeight="600"
        >
          {label}
        </SvgText>
      ))}

      {/* Nut (ivory) */}
      <SvgRect
        x={fretCellSpan(0, hand, FRETBOARD_X_LAYOUT).start}
        y={BOARD_T}
        width={NUT_W}
        height={BOARD_H}
        fill={colors.ivory}
        rx={1}
        stroke={colors.amber.accent}
        strokeWidth={0.5}
      />

      {/* Fret wires (silver vertical lines) */}
      {Array.from({ length: DISPLAY_FRETS }).map((_, i) => (
        <Line
          key={`fw-${i}`}
          x1={fretWireX(i + 1, hand)}
          y1={BOARD_T - 4}
          x2={fretWireX(i + 1, hand)}
          y2={BOARD_B + 4}
          stroke={colors.muted.brown}
          strokeWidth={1.2}
          opacity={0.7}
        />
      ))}

      {/* Fret inlays */}
      {Array.from({ length: 6 }).map((_, si) =>
        Array.from({ length: DISPLAY_FRETS + 1 }).map((_, col) => {
          const inlay = fretInlayKind(col, si)
          if (!inlay) return null
          const cx = fretCenterX(col, hand)
          const cy = stringY(si)
          if (inlay === 'single') {
            return (
              <Circle
                key={`inl-${si}-${col}`}
                cx={cx}
                cy={cy}
                r={4.5}
                fill={colors.muted.brown}
                opacity={0.55}
              />
            )
          }
          if (inlay === 'doubleUpper') {
            return (
              <Circle
                key={`inl-${si}-${col}`}
                cx={cx}
                cy={cy - 8}
                r={3.5}
                fill={colors.muted.brown}
                opacity={0.55}
              />
            )
          }
          if (inlay === 'doubleLower') {
            return (
              <Circle
                key={`inl-${si}-${col}`}
                cx={cx}
                cy={cy + 8}
                r={3.5}
                fill={colors.muted.brown}
                opacity={0.55}
              />
            )
          }
          return null
        }),
      )}

      {/* Strings (horizontal lines, varying thickness) */}
      {Array.from({ length: 6 }).map((_, si) => (
        <Line
          key={`str-${si}`}
          x1={MARGIN_L}
          y1={stringY(si)}
          x2={SVG_W - MARGIN_R}
          y2={stringY(si)}
          stroke={colors.muted.brown}
          strokeWidth={stringLineThicknessPx(si) * 2.2}
          opacity={0.75}
        />
      ))}
    </>
  )
}
