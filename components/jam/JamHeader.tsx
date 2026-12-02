import { Text, View } from 'react-native'
import type { Href } from 'expo-router'
import { History } from 'lucide-react-native'

import { Button } from '@/components/Button'
import { colors } from '@/src/constants/colors'
import type { JamSession } from '@/components/jam/useJamSession'

export function JamHeader({ session }: { session: JamSession }) {
  const {
    router,
    classicTrackDef,
    activeJamTrackSource,
    jamDisplayBpm,
    jamDisplayKey,
    weakAreas,
    personaChoice,
    changePersona,
  } = session

  return (
    <View className="mt-3 mb-2">
      <View className="flex-row items-start justify-between">
        <View className="flex-1 pr-3">
          <Text className="mb-0.5 font-serif text-3xl text-cream">Jam Mode</Text>
          <Text className="font-sans-medium text-sm text-cream">{classicTrackDef.label}</Text>
          <Text className="mt-0.5 font-sans text-xs text-cream/80">
            {activeJamTrackSource}
            {jamDisplayBpm != null ? ` · ${jamDisplayBpm} BPM` : ' · ambient'}
            {jamDisplayKey ? ` · ${jamDisplayKey}` : ''}
          </Text>
          {weakAreas.length > 0 ? (
            <Text className="mt-1 font-sans text-xs text-amber-light/90">
              Focus: {weakAreas.join(', ')}
            </Text>
          ) : null}
        </View>
        <Button
          label="History"
          variant="secondary"
          size="sm"
          icon={<History color={colors.amber.light} size={16} />}
          haptic="light"
          onPress={() => router.push('/(tabs)/jam/history' as Href)}
          accessibilityLabel="Open jam history"
        />
      </View>

      <View className="mt-3 rounded-xl border border-wood-700/45 bg-wood-800/40 px-3 py-2.5">
        <Text className="font-sans-medium text-xs uppercase tracking-wider text-muted-brown">
          Summary style
        </Text>
        <View className="mt-2 flex-row gap-2">
          <Button
            label="Encouraging coach"
            variant={personaChoice === 'encouraging' ? 'primary' : 'secondary'}
            size="sm"
            haptic="light"
            onPress={() => changePersona('encouraging')}
            accessibilityLabel="Encouraging coach summary style"
            containerClassName="flex-1"
          />
          <Button
            label="Technical analyst"
            variant={personaChoice === 'technical' ? 'primary' : 'secondary'}
            size="sm"
            haptic="light"
            onPress={() => changePersona('technical')}
            accessibilityLabel="Technical analyst summary style"
            containerClassName="flex-1"
          />
        </View>
      </View>
    </View>
  )
}
