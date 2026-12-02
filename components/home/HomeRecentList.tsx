import { Text, View } from 'react-native'

import { AnimatedPressable } from '@/components/AnimatedPressable'
import { toast } from '@/components/ToastConfig'
import type { HomeDashboard } from '@/components/home/useHomeDashboard'

export function HomeRecentList({ dashboard: d }: { dashboard: HomeDashboard }) {
  return (
    <View>
      <Text className="mb-3 font-sans-medium text-sm uppercase tracking-wider text-muted-brown">Recently uploaded</Text>
      <View className="gap-2">
        {d.recentItems.length === 0 ? (
          <Text className="font-sans text-sm text-muted-brown">Add a song or finish a session and it&apos;ll show up here.</Text>
        ) : (
          d.recentItems.map((item) => (
            <AnimatedPressable
              key={item.id}
              onPress={() => {
                void d.openLessonRow(item.jobId, item.title).then((error) => {
                  if (error) toast.error(error)
                })
              }}
              className="flex-row items-center justify-between rounded-xl border border-wood-700/50 bg-wood-800/40 px-3 py-2.5 active:bg-wood-800/60"
              accessibilityRole="button"
              accessibilityLabel={`Open session ${item.title}`}
            >
              <View className="flex-1 pr-2">
                <Text className="font-sans-medium text-[15px] text-cream">{item.title}</Text>
                <Text className="mt-0.5 font-sans text-xs text-muted-brown">{item.focus}</Text>
              </View>
              <Text className="font-sans text-xs text-muted-brown">{item.dateLabel}</Text>
            </AnimatedPressable>
          ))
        )}
      </View>
    </View>
  )
}
