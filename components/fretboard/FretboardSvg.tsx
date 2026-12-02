import { Platform, Pressable, ScrollView, Text, View } from 'react-native'
import {
  Defs,
  LinearGradient as SvgLinearGradient,
  RadialGradient as SvgRadialGradient,
  Rect as SvgRect,
  Stop,
  Svg,
} from 'react-native-svg'

import { FretboardSvgBoard } from '@/components/fretboard/FretboardSvgBoard'
import {
  FretboardSvgOverlays,
  type FretboardSvgOverlaysProps,
} from '@/components/fretboard/FretboardSvgOverlays'
import { GuideMarker, SelectedMarker } from '@/components/fretboard/FretboardMarkers'
import { colors } from '@/src/constants/colors'
import {
  DISPLAY_FRETS,
  OPEN_MIDI_BY_ROW,
} from '@/src/music/fretboardCell'
import {
  SVG_H,
  SVG_W,
  fretCenterX,
  overlayLabelForCell,
  stringY,
} from '@/src/music/fretboardGeometry'
import type { SvgCell, SvgSize } from '@/src/music/fretboardSvgLayout'
import type { GuitarHand } from '@/src/preferences/guitarHand'

const SOLO_NOTE_ACTIVE_RED = colors.soloActive

export type FretboardSvgProps = {
  svgSize: SvgSize
  hand: GuitarHand
  svgCells: ReadonlyArray<SvgCell>
  handleCellPress: (stringIdx: number, fret: number) => void
  enableKeyboardInput: boolean
  cell: { row: number; fret: number } | null
  flashMidi: number | null
  pulseKey: number
  fretGuideCells: FretboardSvgOverlaysProps['fretGuideCells']
  activeGuideIndex: number | null
  overlayMode: FretboardSvgOverlaysProps['overlayMode']
  degreeRootPitchClass: number | null
  overlays: Omit<
    FretboardSvgOverlaysProps,
    'hand' | 'fretGuideCells' | 'activeGuideIndex' | 'overlayMode' | 'degreeRootPitchClass' | 'cell'
  >
}

export function FretboardSvg({
  svgSize,
  hand,
  svgCells,
  handleCellPress,
  enableKeyboardInput,
  cell,
  flashMidi,
  pulseKey,
  fretGuideCells,
  activeGuideIndex,
  overlayMode,
  degreeRootPitchClass,
  overlays,
}: FretboardSvgProps) {
  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator
        style={{ width: '100%', height: svgSize.h }}
        contentContainerStyle={{ width: svgSize.w, height: svgSize.h }}
      >
        <View style={{ width: svgSize.w, height: svgSize.h }}>
          {svgSize.w > 0 && (
            <Svg viewBox={`0 0 ${SVG_W} ${SVG_H}`} width={svgSize.w} height={svgSize.h}>
              <Defs>
                <SvgLinearGradient id="woodBg" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0%" stopColor={colors.wood[800]} />
                  <Stop offset="100%" stopColor={colors.wood[900]} />
                </SvgLinearGradient>
                <SvgRadialGradient id="noteGlow" cx="50%" cy="50%" r="50%">
                  <Stop offset="0%" stopColor={SOLO_NOTE_ACTIVE_RED} stopOpacity="0.35" />
                  <Stop offset="100%" stopColor={SOLO_NOTE_ACTIVE_RED} stopOpacity="0" />
                </SvgRadialGradient>
                <SvgRadialGradient id="chordRootGlow" cx="50%" cy="50%" r="50%">
                  <Stop offset="0%" stopColor={colors.amber.accent} stopOpacity="0.45" />
                  <Stop offset="100%" stopColor={colors.amber.accent} stopOpacity="0" />
                </SvgRadialGradient>
              </Defs>

              {/* Wood background */}
              <SvgRect x="0" y="0" width={SVG_W} height={SVG_H} fill="url(#woodBg)" rx="6" />

              <FretboardSvgBoard hand={hand} />

              <FretboardSvgOverlays
                hand={hand}
                fretGuideCells={fretGuideCells}
                activeGuideIndex={activeGuideIndex}
                overlayMode={overlayMode}
                degreeRootPitchClass={degreeRootPitchClass}
                cell={cell}
                {...overlays}
              />

              {/* Tap targets (transparent pressable rects) */}
              {svgCells.map(({ stringIdx, fret, sx, sy, ex, ey }) => (
                <SvgRect
                  key={`tap-${stringIdx}-${fret}`}
                  x={sx}
                  y={sy}
                  width={ex - sx}
                  height={ey - sy}
                  fill="transparent"
                  onPress={() => handleCellPress(stringIdx, fret)}
                />
              ))}
            </Svg>
          )}

          {/* Animated overlays positioned over SVG (selected note pulse) */}
          {cell && svgSize.w > 0 && (
            <View
              style={{
                position: 'absolute',
                left: (fretCenterX(cell.fret, hand) / SVG_W) * svgSize.w - 14,
                top: (stringY(cell.row) / SVG_H) * svgSize.h - 14,
              }}
              pointerEvents="none"
            >
              <SelectedMarker key={pulseKey} flashMidi={flashMidi} />
            </View>
          )}

          {/* Guide marker animated overlays */}
          {fretGuideCells?.map((gc, idx) => {
            if (activeGuideIndex !== idx) return null
            const si = gc.string - 1
            const col = gc.fret
            if (si < 0 || si > 5) return null
            if (!svgSize.w) return null
            const midi = OPEN_MIDI_BY_ROW[si]! + col
            const ol = overlayLabelForCell(overlayMode, midi, degreeRootPitchClass)
            return (
              <View
                key={`gm-anim-${idx}`}
                style={{
                  position: 'absolute',
                  left: (fretCenterX(col, hand) / SVG_W) * svgSize.w - 14,
                  top: (stringY(si) / SVG_H) * svgSize.h - 14,
                }}
                pointerEvents="none"
              >
                <GuideMarker finger={gc.finger} isActive overlayLabel={ol} />
              </View>
            )
          })}

          {/* Mobile touch targets overlay (>=44px for accessibility) */}
          {Platform.OS !== 'web' && svgSize.w > 0 && (
            <View
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: svgSize.w,
                height: svgSize.h,
              }}
              pointerEvents="box-none"
            >
              {Array.from({ length: 6 }).map((_, si) =>
                Array.from({ length: DISPLAY_FRETS + 1 }).map((_, col) => {
                  const cxFrac = fretCenterX(col, hand) / SVG_W
                  const cyFrac = stringY(si) / SVG_H
                  const left = (cxFrac * svgSize.w) - 22
                  const top = (cyFrac * svgSize.h) - 22
                  return (
                    <Pressable
                      key={`mt-${si}-${col}`}
                      onPress={() => handleCellPress(si, col)}
                      style={{
                        position: 'absolute',
                        left: Math.max(0, left),
                        top: Math.max(0, top),
                        width: 44,
                        height: 44,
                      }}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`String ${si + 1}, fret ${col}`}
                    />
                  )
                }),
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Keyboard shortcut overlay on web */}
      {enableKeyboardInput && Platform.OS === 'web' && (
        <View
          className="absolute bottom-1 right-1 rounded-md border border-wood-600/30 bg-wood-900/80 px-2 py-1"
          pointerEvents="none"
        >
          <Text className="font-mono text-[9px] text-muted-brown">
            ⌨ 1-0=frets · Q–P=str6 · A–L=str5 · Z–M=str4 · ⇧shift flips top 2 rows
          </Text>
        </View>
      )}
    </>
  )
}
