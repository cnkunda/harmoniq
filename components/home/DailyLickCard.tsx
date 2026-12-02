import { Text, View } from 'react-native'
import { ChevronRight, X } from 'lucide-react-native'

import { AnimatedPressable } from '@/components/AnimatedPressable'
import { DailyLickFretboard, DifficultyDots } from '@/components/home/DailyLickFretboard'
import { Pill } from '@/components/Pill'
import { colors } from '@/src/constants/colors'
import type { HomeDashboard } from '@/components/home/useHomeDashboard'

export function DailyLickCard({ dashboard: d }: { dashboard: HomeDashboard }) {
  if (!d.dailyLick || d.dailyLickDismissed || !d.suggestion) return null
  if (d.suggestion.kind === 'cold_start' && d.lessons.length === 0) return null

  const dailyLick = d.dailyLick

  return (
    <View className="relative mb-6 overflow-hidden rounded-2xl border border-hairline bg-wood-800/40">
      <AnimatedPressable
        onPress={() => void d.startDailyLick()}
        haptic="light"
        accessibilityRole="button"
        accessibilityLabel="Start daily lick"
      >
        <View className="p-5">
          <Text className="mb-1 font-sans-medium text-xs uppercase tracking-wider text-amber-accent/80">
            Daily Lick
          </Text>
          <Text className="mb-2 font-serif text-xl text-cream">{dailyLick.name}</Text>
          <Text className="mb-3 font-sans text-sm italic leading-relaxed text-cream/80">
            &ldquo;{dailyLick.description}&rdquo;
          </Text>
          <DailyLickFretboard cells={dailyLick.pattern.fretboardCells} caption={dailyLick.pattern.caption} />
          <View className="flex-row flex-wrap items-center gap-2">
            <Pill className="px-2.5 py-1">
              <DifficultyDots level={dailyLick.pattern.difficulty} />
            </Pill>
            {dailyLick.pattern.techniqueTags.map((tag) => (
              <Pill key={tag}>{tag.replace(/_/g, ' ')}</Pill>
            ))}
          </View>
        </View>
      </AnimatedPressable>
      <View className="absolute right-3 top-3 z-10 flex-row items-center gap-1.5">
        <View className="h-7 w-7 items-center justify-center rounded-full bg-wood-900/70">
          <AnimatedPressable
            onPress={() => d.setLickDateOffset((p) => p + 1)}
            accessibilityRole="button"
            accessibilityLabel="Next lick"
          >
            <ChevronRight color={colors.amber.accent} size={14} strokeWidth={2.5} />
          </AnimatedPressable>
        </View>
        <View className="h-7 w-7 items-center justify-center rounded-full bg-wood-900/70">
          <AnimatedPressable
            onPress={() => void d.onDismissDailyLick()}
            accessibilityRole="button"
            accessibilityLabel="Dismiss daily lick"
          >
            <X color={colors.amber.accent} size={14} strokeWidth={2.5} />
          </AnimatedPressable>
        </View>
      </View>
    </View>
  )
}
