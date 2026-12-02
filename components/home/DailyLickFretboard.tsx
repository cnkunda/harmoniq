import React, { useMemo } from 'react'
import { Text, View } from 'react-native'
import Svg, { Circle as SvgCircle, Line as SvgLine, Polygon as SvgPolygon } from 'react-native-svg'

import { colors } from '@/src/constants/colors'

const STRING_YS = [15, 37, 59, 81, 103, 125]

export interface FretCell {
  string: number
  fret: number
  variant: 'primary' | 'secondary'
}

export function DailyLickFretboard({ cells, caption: captionProp }: { cells: readonly FretCell[]; caption?: string | null }) {
  const sorted = useMemo(() => [...cells].sort((a, b) => a.fret - b.fret || a.string - b.string), [cells])

  const minFret = useMemo(() => Math.min(...cells.map((c) => c.fret), 0), [cells])
  const maxFret = useMemo(() => Math.max(...cells.map((c) => c.fret), 4), [cells])
  const fretSpan = useMemo(() => Math.max(maxFret - minFret, 3), [maxFret, minFret])

  function fretToX(fret: number): number {
    return 40 + ((fret - minFret) / fretSpan) * 480
  }

  function dotX(fret: number): number {
    if (fret <= 0) return fretToX(-0.5)
    return (fretToX(fret - 1) + fretToX(fret)) / 2
  }

  function stringToY(string: number): number {
    return STRING_YS[6 - string]!
  }

  const groups = useMemo(() => {
    if (!sorted.length) return [] as FretCell[][]
    const result: FretCell[][] = [[sorted[0]!]]
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i]!.fret - sorted[i - 1]!.fret > 3) {
        result.push([sorted[i]!])
      } else {
        result[result.length - 1]!.push(sorted[i]!)
      }
    }
    return result
  }, [sorted])

  const GROUP_COLORS = [colors.amber.accent, colors.ember, colors.amber.light, colors.chartGroup]

  const connectors = useMemo(() => {
    const result: { fromX: number; toX: number; y: number }[] = []
    for (let i = 0; i < groups.length - 1; i++) {
      const g1 = groups[i]!
      const g2 = groups[i + 1]!
      const g1maxX = Math.max(...g1.map((c) => dotX(c.fret)))
      const g2minX = Math.min(...g2.map((c) => dotX(c.fret)))
      const midY1 = g1.reduce((sum, c) => sum + stringToY(c.string), 0) / g1.length
      const midY2 = g2.reduce((sum, c) => sum + stringToY(c.string), 0) / g2.length
      result.push({ fromX: g1maxX + 10, toX: g2minX - 10, y: (midY1 + midY2) / 2 })
    }
    return result
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, minFret, maxFret, fretSpan])

  if (!cells.length) return null

  const displayCaption = captionProp ?? 'Position shifts left to right'

  return (
    <View className="mb-3 w-full">
      <Svg width="100%" height={130} viewBox="0 0 560 130" preserveAspectRatio="xMidYMid meet">
        <SvgLine x1={20} y1={15} x2={20} y2={125} stroke={colors.cream} opacity={0.3} strokeWidth={2} />

        {Array.from({ length: fretSpan + 1 }).map((_, fi) => {
          const x = fretToX(minFret + fi)
          return (
            <SvgLine key={`f${fi}`} x1={x} y1={15} x2={x} y2={125} stroke={colors.hairline} opacity={0.35} strokeWidth={0.6} />
          )
        })}

        {STRING_YS.map((y, si) => (
          <SvgLine key={`s${si}`} x1={20} y1={y} x2={540} y2={y} stroke={colors.hairline} strokeWidth={si === 0 || si === 5 ? 0.6 : 0.4} />
        ))}

        {groups.map((group, gi) => (
          <React.Fragment key={`g${gi}`}>
            {group.map((cell, di) => (
              <SvgCircle
                key={`d${gi}-${di}`}
                cx={dotX(cell.fret)}
                cy={stringToY(cell.string)}
                r={5}
                fill={GROUP_COLORS[gi % GROUP_COLORS.length]}
                opacity={cell.variant === 'primary' ? 0.95 : 0.55}
              />
            ))}
          </React.Fragment>
        ))}

        {connectors.map((c, i) => (
          <React.Fragment key={`a${i}`}>
            <SvgLine x1={c.fromX} y1={c.y} x2={c.toX} y2={c.y} stroke={colors.ember} strokeWidth={2} />
            <SvgPolygon points={`${c.toX},${c.y - 5} ${c.toX + 8},${c.y} ${c.toX},${c.y + 5}`} fill={colors.ember} />
          </React.Fragment>
        ))}
      </Svg>
      <Text className="mt-1 text-center font-mono text-[10px] text-muted-brown">{displayCaption}</Text>
    </View>
  )
}

export function DifficultyDots({ level }: { level: number }) {
  return (
    <View className="flex-row items-center gap-1">
      {Array.from({ length: 5 }).map((_, i) => (
        <View
          key={i}
          className={`h-1.5 w-1.5 rounded-full ${i < level ? 'bg-amber-accent' : 'bg-hairline'}`}
        />
      ))}
    </View>
  )
}
