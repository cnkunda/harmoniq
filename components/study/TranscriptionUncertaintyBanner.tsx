import { Text, View } from 'react-native'
import { X } from 'lucide-react-native'

import { AnimatedPressable } from '@/components/AnimatedPressable'
import { colors } from '@/src/constants/colors'
import { createLogger } from '@/src/utils/logger'

const log = createLogger('[Study]')

export type TranscriptionUncertaintyBannerProps = {
  stems: Record<string, unknown> | null | undefined
  stemRoutingOverride: string | null
  onStemRoutingOverrideChange: (stemName: string) => void
  onDismiss: () => void
  onSlowDown: () => void
}

export function TranscriptionUncertaintyBanner({
  stems,
  stemRoutingOverride,
  onStemRoutingOverrideChange,
  onDismiss,
  onSlowDown,
}: TranscriptionUncertaintyBannerProps) {
  return (
    <View className="mx-4 rounded-xl border border-amber-accent/50 bg-amber-accent/10 p-4">
      <View className="mb-2 flex-row items-center justify-between">
        <Text className="font-sans-medium text-amber-accent">
          Transcription Uncertainty
        </Text>
        <AnimatedPressable
          haptic="light"
          onPress={onDismiss}
          hitSlop={8}
        >
          <X color={colors.amber.accent} size={16} />
        </AnimatedPressable>
      </View>
      <Text className="mb-3 font-sans text-sm text-cream">
        We can't be fully sure about this transcription.
        {'\n'}
        This part is a rough approximation — use it as a guide, not a rule.
      </Text>

      {/* Stem routing override UI */}
      {stems && Object.keys(stems).length > 1 && (
        <View className="mb-3">
          <Text className="mb-2 font-sans-medium text-xs text-cream">
            Re-route stem source:
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {Object.keys(stems).map((stemName) => (
              <AnimatedPressable
                key={stemName}
                className={`rounded-xl border px-3 py-1.5 ${stemRoutingOverride === stemName
                  ? 'border-amber-accent bg-amber-accent/20'
                  : 'border-wood-600/30 bg-wood-800/50'
                  }`}
                onPress={() => {
                  onStemRoutingOverrideChange(stemName)
                  log.debug('stem routing override:', stemName)
                }}
              >
                <Text
                  className={`font-sans-medium text-xs ${stemRoutingOverride === stemName ? 'text-amber-accent' : 'text-cream'
                    }`}
                >
                  {stemName}
                </Text>
              </AnimatedPressable>
            ))}
          </View>
        </View>
      )}

      <View className="flex-row gap-2">
        <AnimatedPressable
          className="flex-1 rounded-xl border border-amber-accent/30 bg-amber-accent/20 px-3 py-2.5"
          onPress={onSlowDown}
        >
          <Text className="text-center font-sans-medium text-sm text-cream">
            Slow Down & Verify
          </Text>
        </AnimatedPressable>
        <AnimatedPressable
          className="flex-1 rounded-xl border border-wood-600/30 bg-wood-800/50 px-3 py-2.5"
          onPress={onDismiss}
        >
          <Text className="text-center font-sans-medium text-sm text-cream">
            Continue Anyway
          </Text>
        </AnimatedPressable>
      </View>
    </View>
  )
}
