import { Platform, Text, View } from 'react-native'

import { AnimatedPressable } from '@/components/AnimatedPressable'
import { ErrorBanner } from '@/components/ErrorBanner'
import { mapBrowserMicBlockedForJam, toErrorBannerProps } from '@/src/errors/mapErrorToUi'
import type { JamSession } from '@/components/jam/useJamSession'

export function JamBanners({ session }: { session: JamSession }) {
  const {
    activePlanJamSlot,
    currentPlan,
    currentSlotIndex,
    finalPlanStep,
    completePlanSlot,
    lessonBed,
    setLessonBed,
    jamParams,
    webMicBlocked,
    micBannerKey,
    retryMic,
    setWebMicBlocked,
  } = session

  return (
    <>
      {activePlanJamSlot != null && currentPlan?.slots?.length ? (
        <View className="mb-2 rounded-xl border border-amber-accent/40 bg-amber-accent/12 px-3 py-2">
          <Text className="font-sans-medium text-sm text-cream">
            Practice plan · {currentSlotIndex + 1} of {currentPlan.slots.length}
            {activePlanJamSlot.title?.trim() ? ` · ${activePlanJamSlot.title.trim()}` : ''}
          </Text>
          <Text className="mt-1 font-sans text-xs leading-snug text-muted-light">
            {finalPlanStep
              ? 'This is the last section in your plan. When you are done jamming, complete the session to clear the plan and go home.'
              : 'When you are done jamming, continue to the next section in your plan.'}
          </Text>
          <AnimatedPressable
            haptic="light"
            onPress={completePlanSlot}
            className="mt-3 min-h-[48px] justify-center rounded-xl bg-amber-accent px-4 py-3"
            accessibilityRole="button"
            accessibilityLabel={finalPlanStep ? 'Complete practice session and return home' : 'Go to next section in practice plan'}
          >
            <Text className="text-center font-sans-medium text-base text-wood-900">
              {finalPlanStep ? 'Complete session' : 'Next section'}
            </Text>
          </AnimatedPressable>
        </View>
      ) : null}

      {lessonBed ? (
        <View className="mb-3 rounded-xl border border-amber-accent/35 bg-amber-accent/10 px-3 py-2">
          <View className="flex-row items-start justify-between gap-3">
            <View className="flex-1">
              <Text className="font-sans-medium text-sm text-cream">
                Lesson bed · {lessonBed.songTitle}
                {lessonBed.sectionLabel ? ` · ${lessonBed.sectionLabel}` : ''}
              </Text>
              <Text className="mt-0.5 font-sans text-xs text-muted-light">
                Key, tempo and progression prefilled from your song.
                {jamParams.targetRate ? ` Target speed ${Math.round(Number(jamParams.targetRate) * 100)}%.` : ''}
                {jamParams.loopBars ? ` Loop ${jamParams.loopBars} bars.` : ''}
                {' '}Adjust below, then start jamming.
              </Text>
            </View>
            <AnimatedPressable
              onPress={() => setLessonBed(null)}
              haptic="light"
              className="rounded-lg border border-wood-600/40 bg-wood-900/40 px-2.5 py-1.5"
              accessibilityRole="button"
              accessibilityLabel="Clear lesson bed context"
            >
              <Text className="font-sans text-[10px] text-muted-light">Clear</Text>
            </AnimatedPressable>
          </View>
        </View>
      ) : null}

      {webMicBlocked && Platform.OS === 'web' ? (
        <ErrorBanner
          key={`mic-${micBannerKey}`}
          dismissible={false}
          className="mb-4"
          {...toErrorBannerProps(mapBrowserMicBlockedForJam(), {
            onRetry: () => retryMic(),
            onDismiss: () => setWebMicBlocked(false),
            onOpenSettings: () => retryMic(),
            onContinue: () => setWebMicBlocked(false),
          })}
        />
      ) : null}
    </>
  )
}
