import { ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { RecentProgress } from '@/components/RecentProgress'
import { WeakAreaPulse } from '@/components/WeakAreaPulse'
import {
  DailyLickCard,
  HomeGreeting,
  HomeQuickActions,
  HomeRecentList,
  HomeSuggestionCard,
} from '@/components/home'
import { useHomeDashboard } from '@/components/home/useHomeDashboard'
import { useTabContentInset } from '@/src/layout/useTabContentInset'

export default function HomeScreen() {
  const tabInset = useTabContentInset()
  const d = useHomeDashboard()

  return (
    <SafeAreaView className="flex-1 bg-wood-900" edges={['top', 'left', 'right']}>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: tabInset }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View className="w-full max-w-4xl self-center px-6 pb-8 pt-4">
          <HomeGreeting />
          <HomeSuggestionCard dashboard={d} />
          <DailyLickCard dashboard={d} />

          {d.suggestion && d.suggestion.kind !== 'cold_start' && d.weakPulseNode ? (
            <WeakAreaPulse node={d.weakPulseNode} />
          ) : null}

          <View className="mb-8">
            <RecentProgress sessions={d.sessionsLog.slice(0, 5)} />
          </View>

          <View className="flex-col gap-8">
            <HomeRecentList dashboard={d} />
            <HomeQuickActions dashboard={d} />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}
