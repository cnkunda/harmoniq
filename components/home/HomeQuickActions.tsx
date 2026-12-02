import { Text, View } from 'react-native'
import type { Href } from 'expo-router'
import { Activity, Headphones, Library as LibraryIcon, Music, Plus } from 'lucide-react-native'

import { AnimatedPressable } from '@/components/AnimatedPressable'
import { colors } from '@/src/constants/colors'
import type { HomeDashboard } from '@/components/home/useHomeDashboard'

export function HomeQuickActions({ dashboard: d }: { dashboard: HomeDashboard }) {
  return (
    <View>
      <Text className="mb-4 font-sans-medium text-sm uppercase tracking-wider text-muted-brown">Quick actions</Text>
      <View className="flex-row flex-wrap gap-3">
        <AnimatedPressable
          onPress={d.goAnalyze}
          className="min-h-[128px] min-w-[148px] flex-1 items-center justify-center gap-3 rounded-xl border border-wood-700/50 bg-wood-800/40 px-4 py-5 active:bg-wood-700/50"
          accessibilityRole="button"
          accessibilityLabel="Add a song"
        >
          <View className="h-12 w-12 items-center justify-center rounded-full bg-wood-700">
            <Plus color={colors.amber.light} size={22} strokeWidth={2} />
          </View>
          <Text className="text-center font-sans-medium text-sm text-cream">Add a song</Text>
        </AnimatedPressable>
        <AnimatedPressable
          onPress={d.goLibrary}
          className="min-h-[128px] min-w-[148px] flex-1 items-center justify-center gap-3 rounded-xl border border-wood-700/50 bg-wood-800/40 px-4 py-5 active:bg-wood-700/50"
          accessibilityRole="button"
          accessibilityLabel="Open library"
        >
          <View className="h-12 w-12 items-center justify-center rounded-full bg-wood-700">
            <LibraryIcon color={colors.amber.light} size={22} strokeWidth={2} />
          </View>
          <Text className="text-center font-sans-medium text-sm text-cream">Open library</Text>
        </AnimatedPressable>
        <AnimatedPressable
          onPress={d.goListening}
          className="min-h-[128px] min-w-[148px] flex-1 items-center justify-center gap-3 rounded-xl border border-wood-700/50 bg-wood-800/40 px-4 py-5 active:bg-wood-700/50"
          accessibilityRole="button"
          accessibilityLabel="Open mic"
        >
          <View className="h-12 w-12 items-center justify-center rounded-full bg-wood-700">
            <Headphones color={colors.amber.light} size={22} strokeWidth={2} />
          </View>
          <Text className="text-center font-sans-medium text-sm text-cream">Open Mic</Text>
        </AnimatedPressable>
        <AnimatedPressable
          onPress={() => d.router.push('/scale-explorer' as Href)}
          className="min-h-[128px] min-w-[148px] flex-1 items-center justify-center gap-3 rounded-xl border border-wood-700/50 bg-wood-800/40 px-4 py-5 active:bg-wood-700/50"
          accessibilityRole="button"
          accessibilityLabel="Scale Explorer"
        >
          <View className="h-12 w-12 items-center justify-center rounded-full bg-wood-700">
            <Music color={colors.amber.light} size={22} strokeWidth={2} />
          </View>
          <Text className="text-center font-sans-medium text-sm text-cream">Scales</Text>
        </AnimatedPressable>
        <AnimatedPressable
          onPress={() => d.router.push('/(tabs)/progress/pulse' as Href)}
          className="min-h-[128px] min-w-[148px] flex-1 items-center justify-center gap-3 rounded-xl border border-wood-700/50 bg-wood-800/40 px-4 py-5 active:bg-wood-700/50"
          accessibilityRole="button"
          accessibilityLabel="Open Chord Pulse"
        >
          <View className="h-12 w-12 items-center justify-center rounded-full bg-wood-700">
            <Activity color={colors.amber.light} size={22} strokeWidth={2} />
          </View>
          <Text className="text-center font-sans-medium text-sm text-cream">Chord Pulse</Text>
        </AnimatedPressable>
      </View>
    </View>
  )
}
