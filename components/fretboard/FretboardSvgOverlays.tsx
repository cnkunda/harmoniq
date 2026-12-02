import { Circle, G, Path, Text as SvgText } from 'react-native-svg'

import { FINGER_COLORS } from '@/components/fretboard/FretboardMarkers'
import type { FretboardChordCell, FretboardLastCellResult } from '@/components/fretboard/types'
import { colors } from '@/src/constants/colors'
import { DISPLAY_FRETS, OPEN_MIDI_BY_ROW } from '@/src/music/fretboardCell'
import {
  fretCenterX,
  overlayLabelForCell,
  scaleHighlightActive,
  stringY,
} from '@/src/music/fretboardGeometry'
import { pitchClassLabelFromMidi } from '@/src/music/noteNames'
import { techniqueLabel } from '@/src/music/techniques'
import type { GuitarHand } from '@/src/preferences/guitarHand'
import type { FretboardOverlayMode } from '@/src/utils/fretboardShareState'

const SOLO_NOTE_ACTIVE_RED = colors.soloActive
const SOLO_NOTE_CORE_TERRACOTTA = colors.danger
const CHORD_CIRCLE_OPACITY_DEFAULT = 0.85
const CHORD_CIRCLE_OPACITY_NON_ROOT_DEFAULT = 0.55
const CHORD_CIRCLE_OPACITY_ENHANCED = 0.3

export type FretboardSvgOverlaysProps = {
  hand: GuitarHand
  harmonicContextMode: 'key_context' | 'chord_only' | 'off'
  scalePitchClasses: readonly number[] | null | undefined
  activeNotes: ReadonlyArray<{ string: number; fret: number; midi?: number }>
  chordPosSet: ReadonlySet<string>
  showChords: boolean
  chordCells: ReadonlyArray<FretboardChordCell> | null
  isEnhancedView: boolean
  chordPcSet: ReadonlySet<number>
  showSoloNotes: boolean
  lastCellResult: FretboardLastCellResult | null
  fretGuideCells: ReadonlyArray<{
    string: number
    fret: number
    variant: 'primary' | 'secondary'
    finger?: 1 | 2 | 3 | 4
  }> | null
  activeGuideIndex: number | null
  overlayMode: FretboardOverlayMode
  degreeRootPitchClass: number | null
  cell: { row: number; fret: number } | null
  selectedTechniques: readonly string[]
}

export function FretboardSvgOverlays({
  hand,
  harmonicContextMode,
  scalePitchClasses,
  activeNotes,
  chordPosSet,
  showChords,
  chordCells,
  isEnhancedView,
  chordPcSet,
  showSoloNotes,
  lastCellResult,
  fretGuideCells,
  activeGuideIndex,
  overlayMode,
  degreeRootPitchClass,
  cell,
  selectedTechniques,
}: FretboardSvgOverlaysProps) {
  const feedbackRingColor = lastCellResult
    ? lastCellResult.result === 'hit'
      ? colors.success
      : lastCellResult.result === 'close'
        ? colors.amber.accent
        : colors.danger
    : null

  const feedbackX = lastCellResult ? fretCenterX(lastCellResult.fret, hand) : 0
  const feedbackY = lastCellResult ? stringY(lastCellResult.row) : 0

  return (
    <>
      {/* Commit B2: Scale tone circles — only in key_context mode */}
      {harmonicContextMode === 'key_context' && Array.from({ length: 6 }).map((_, si) =>
        Array.from({ length: DISPLAY_FRETS + 1 }).map((_, col) => {
          if (!scaleHighlightActive(scalePitchClasses, si, col)) return null
          const midi = OPEN_MIDI_BY_ROW[si]! + col
          const posKey = `${si + 1}-${col}`
          // Skip positions occupied by active solo notes or chord circles
          if (activeNotes.some(n => n.midi === midi)) return null
          if (chordPosSet.has(posKey)) return null
          return (
            <Circle
              key={`sc-${si}-${col}`}
              cx={fretCenterX(col === 0 ? 0 : col, hand)}
              cy={stringY(si)}
              r={7}
              fill={colors.success}
              opacity={0.15}
              stroke={colors.success}
              strokeWidth={0.8}
              strokeOpacity={0.4}
            />
          )
        }),
      )}

      {/* Chord voicing circles */}
      {showChords && chordCells?.map((cc, idx) => {
        const si = cc.string - 1
        const col = cc.fret
        if (si < 0 || si > 5) return null
        const isRoot = cc.interval === 0
        // Check if this note is already an active note
        const isActiveChordNote = activeNotes.some(n => n.string === cc.string && n.fret === cc.fret)
        if (isActiveChordNote) return null // active notes render separately
        if (isEnhancedView) {
          return (
            <Circle
              key={`ch-${idx}`}
              cx={fretCenterX(col, hand)}
              cy={stringY(si)}
              r={isRoot ? 7 : 5}
              fill={colors.amber.accent}
              opacity={CHORD_CIRCLE_OPACITY_ENHANCED}
            />
          )
        }
        return (
          <Circle
            key={`ch-${idx}`}
            cx={fretCenterX(col, hand)}
            cy={stringY(si)}
            r={isRoot ? 8 : 6}
            fill={isRoot ? colors.amber.accent : colors.amber.light}
            opacity={isRoot ? CHORD_CIRCLE_OPACITY_DEFAULT : CHORD_CIRCLE_OPACITY_NON_ROOT_DEFAULT}
            stroke={isRoot ? colors.amber.accent : colors.amber.light}
            strokeWidth={0.5}
          />
        )
      })}

      {/* Active notes (terracotta + glow ring in enhanced modes, red in solo mode) */}
      {showSoloNotes && activeNotes.map((note, idx) => {
        const si = note.string - 1
        const col = note.fret
        if (si < 0 || si > 5) return null
        const cx = fretCenterX(col, hand)
        const cy = stringY(si)
        const pitchLabel = note.midi ? pitchClassLabelFromMidi(note.midi) : ''
        if (isEnhancedView) {
          const notePc = note.midi != null ? ((Math.round(note.midi) % 12) + 12) % 12 : -1
          const isChordTone = chordPcSet.has(notePc)
          const ringColor = isChordTone ? colors.amber.light : colors.chromatic
          const glowColor = isChordTone ? colors.amber.light : colors.chromatic
          return (
            <G key={`an-${idx}`}>
              <Circle cx={cx} cy={cy} r={14} fill={glowColor} opacity={0.2} />
              <Circle cx={cx} cy={cy} r={7} fill={SOLO_NOTE_CORE_TERRACOTTA} />
              <Circle cx={cx} cy={cy} r={10} fill="none" stroke={ringColor} strokeWidth={2} opacity={0.9} />
              {pitchLabel ? (
                <SvgText
                  x={cx}
                  y={cy + 3.5}
                  textAnchor="middle"
                  fill={colors.white}
                  fontSize={8}
                  fontWeight="700"
                  stroke={colors.wood[900]}
                  strokeWidth={2.5}
                >
                  {pitchLabel}
                </SvgText>
              ) : null}
            </G>
          )
        }
        return (
          <G key={`an-${idx}`}>
            <Circle cx={cx} cy={cy} r={14} fill="url(#noteGlow)" />
            <Circle cx={cx} cy={cy} r={7} fill={SOLO_NOTE_ACTIVE_RED} />
            {pitchLabel ? (
              <SvgText
                x={cx}
                y={cy + 3.5}
                textAnchor="middle"
                fill={colors.white}
                fontSize={8}
                fontWeight="700"
                stroke={colors.wood[900]}
                strokeWidth={2.5}
              >
                {pitchLabel}
              </SvgText>
            ) : null}
          </G>
        )
      })}

      {/* Feedback ring (Play tab hit/miss) */}
      {lastCellResult && (
        <Circle
          cx={feedbackX}
          cy={feedbackY}
          r={10}
          fill="none"
          stroke={feedbackRingColor!}
          strokeWidth={2.5}
          opacity={0.85}
        />
      )}

      {/* Guide markers */}
      {fretGuideCells?.map((gc, idx) => {
        const si = gc.string - 1
        const col = gc.fret
        if (si < 0 || si > 5) return null
        const isActive = activeGuideIndex === idx
        const midi = OPEN_MIDI_BY_ROW[si]! + col
        const ol = overlayLabelForCell(overlayMode, midi, degreeRootPitchClass)
        const fc = gc.finger ? FINGER_COLORS[gc.finger] : { fill: colors.amber.accent, border: colors.amber.accent }
        const ringR = isActive ? 11 : 9
        return (
          <G key={`gm-${idx}`}>
            <Circle
              cx={fretCenterX(col, hand)}
              cy={stringY(si)}
              r={ringR}
              fill={fc.fill + '30'}
              stroke={fc.border}
              strokeWidth={1.5}
              opacity={isActive ? 0.9 : 0.5}
            />
            <SvgText
              x={fretCenterX(col, hand)}
              y={stringY(si) + 3.5}
              textAnchor="middle"
              fill={colors.wood[900]}
              fontSize={ol && ol.length > 1 ? 8 : 10}
              fontWeight="700"
            >
              {ol ?? (gc.finger ? gc.finger.toString() : '')}
            </SvgText>
          </G>
        )
      })}

      {/* Overlay labels */}
      {overlayMode !== 'off' && !fretGuideCells && (
        Array.from({ length: 6 }).map((_, si) =>
          Array.from({ length: DISPLAY_FRETS + 1 }).map((_, col) => {
            const midi = OPEN_MIDI_BY_ROW[si]! + col
            const label = overlayLabelForCell(overlayMode, midi, degreeRootPitchClass)
            if (!label) return null
            return (
              <SvgText
                key={`ol-${si}-${col}`}
                x={fretCenterX(col, hand)}
                y={stringY(si) + 3}
                textAnchor="middle"
                fill={colors.muted.brown}
                fontSize={7}
                fontFamily="JetBrainsMono-Regular"
                opacity={0.8}
              >
                {label}
              </SvgText>
            )
          }),
        )
      )}

      {/* F5: technique arcs over the selected note */}
      {cell && selectedTechniques.includes('bend') ? (
        <Path
          d={(() => {
            const cx = fretCenterX(cell.fret, hand)
            const cy = stringY(cell.row)
            return `M ${cx - 11} ${cy - 9} Q ${cx} ${cy - 30} ${cx + 11} ${cy - 9}`
          })()}
          stroke={colors.danger}
          strokeWidth={1.8}
          fill="none"
          strokeLinecap="round"
        />
      ) : null}
      {cell && selectedTechniques.includes('vibrato') ? (
        <Path
          d={(() => {
            const cx = fretCenterX(cell.fret, hand)
            const cy = stringY(cell.row)
            return `M ${cx - 16} ${cy - 20} q 3 -6 6 0 t 6 0 t 6 0 t 6 0`
          })()}
          stroke={colors.amber.accent}
          strokeWidth={1.6}
          fill="none"
          strokeLinecap="round"
        />
      ) : null}
      {cell && selectedTechniques.length > 0 ? (
        <SvgText
          x={fretCenterX(cell.fret, hand)}
          y={stringY(cell.row) - 34}
          textAnchor="middle"
          fill={colors.cream}
          fontSize={8}
          fontFamily="JetBrainsMono-Regular"
        >
          {selectedTechniques.map(techniqueLabel).join(' · ')}
        </SvgText>
      ) : null}
    </>
  )
}
