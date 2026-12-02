import { Text, View } from 'react-native'
import { ChevronRight, Clock, Link2, ListMusic, Music, Play, Plus } from 'lucide-react-native'

import { AnimatedPressable } from '@/components/AnimatedPressable'
import { PracticeModeTabs } from '@/components/home/PracticeModeTabs'
import { SongPickerCard } from '@/components/home/SongPickerCard'
import { TodaysPlanCard, TodaysPlanCardLoading } from '@/components/TodaysPlanCard'
import { WoodGradient } from '@/components/WoodGradient'
import { colors } from '@/src/constants/colors'
import type { HomeDashboard } from '@/components/home/useHomeDashboard'

function DurationBadge({ minutes }: { minutes: number }) {
  return (
    <View className="flex-row items-center gap-1 rounded-lg border border-wood-700 bg-wood-800/50 px-3 py-1.5">
      <Clock color={colors.muted.brown} size={16} strokeWidth={2} />
      <Text className="font-sans text-sm text-muted-brown">~{minutes} min</Text>
    </View>
  )
}

export type HomeSuggestionCardProps = {
  dashboard: HomeDashboard
}

export function HomeSuggestionCard({ dashboard: d }: HomeSuggestionCardProps) {
  return (
    <>
      {d.showPracticeModeTabs ? (
        <PracticeModeTabs
          mode={d.homePracticeMode}
          onChange={(mode) => {
            void d.setHomePracticeMode(mode)
          }}
        />
      ) : null}

      <WoodGradient
        variant="translucentCard"
        className="relative mb-6 overflow-hidden rounded-2xl border border-wood-600/50 shadow-soft-wood"
        style={{ elevation: 8 }}
      >
        <View className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-amber-accent/10" />
        <View className="relative z-10 p-6">
          {d.suggestion == null ? (
            d.loadError ? (
              <View>
                <Text className="font-sans text-sm text-cream">Could not load your suggestion.</Text>
                <AnimatedPressable
                  onPress={() => void d.refresh()}
                  className="mt-4 rounded-xl border border-amber-accent/60 bg-wood-900/50 px-4 py-3"
                  accessibilityRole="button"
                  accessibilityLabel="Retry loading suggestion"
                >
                  <Text className="text-center font-sans-medium text-amber-light">Retry</Text>
                </AnimatedPressable>
              </View>
            ) : (
              <Text className="font-sans text-sm text-cream">Loading suggestion…</Text>
            )
          ) : d.homePracticeMode === 'plan' &&
            d.practicePlanMode === 'resume' &&
            !d.practicePlanLoading &&
            d.practicePlan?.slots?.length ? (
            <TodaysPlanCard
              plan={d.practicePlan}
              sessionMinutes={d.recommendedMinutes}
              currentSlotIndex={d.displayedPlanSlotIndex}
              onStart={() => void d.onStartPracticePlan()}
              busy={d.planStartBusy}
              errorText={d.practicePlanStartError}
              mode="resume"
              onReset={d.onResetPracticePlan}
            />
          ) : d.suggestion.kind === 'cold_start' && d.lessons.length === 0 ? (
            <View className="w-full max-w-md self-center">
              <View className="items-center">
                <View className="h-16 w-16 items-center justify-center rounded-full border border-amber-accent/50">
                  <Music color={colors.amber.accent} size={28} strokeWidth={1.5} />
                </View>
                <Text className="mt-6 text-center font-serif text-2xl text-cream">Kick off your practice</Text>
                <Text className="mt-4 max-w-sm text-center font-sans text-base leading-7 text-muted-brown">
                  Take a style quiz, try a demo session, add a song, or connect to your Spotify.
                </Text>
              </View>

              <View className="mt-8 w-full">
                <Text className="mb-3 font-sans-medium text-xs uppercase tracking-wider text-muted-brown">
                  Get started
                </Text>
                <View className="gap-3">
                  <AnimatedPressable
                    onPress={() => d.router.push('/onboarding/taste-quiz')}
                    haptic="medium"
                    className="w-full flex-row items-center justify-center gap-2 rounded-lg bg-amber-accent px-4 py-3.5"
                    accessibilityRole="button"
                    accessibilityLabel="Open style quiz"
                  >
                    <ListMusic color={colors.wood[900]} size={20} strokeWidth={2} />
                    <Text className="font-sans-medium text-base text-wood-900">Style quiz</Text>
                  </AnimatedPressable>
                  <AnimatedPressable
                    onPress={() => void d.onStartDemoLesson()}
                    disabled={d.demoBusy}
                    haptic="light"
                    className="w-full flex-row items-center justify-center gap-2 rounded-lg border border-wood-600 bg-wood-800/60 px-4 py-3 disabled:opacity-50"
                    accessibilityRole="button"
                    accessibilityLabel="Play demo session"
                  >
                    <Play color={colors.amber.light} size={20} fill={colors.amber.light} strokeWidth={0} />
                    <Text className="font-sans-medium text-sm text-cream">
                      {d.demoBusy ? 'Opening…' : 'Play demo session'}
                    </Text>
                  </AnimatedPressable>
                </View>
              </View>

              <View className="mt-7 w-full border-t border-wood-600/45 pt-5">
                <Text className="mb-3 font-sans-medium text-xs uppercase tracking-wider text-muted-brown">
                  More ways to begin
                </Text>
                <View className="gap-2">
                  <AnimatedPressable
                    onPress={d.goAnalyze}
                    className="flex-row items-center gap-3 rounded-lg border border-wood-600/50 bg-wood-800/35 px-4 py-3.5 active:opacity-90"
                    accessibilityRole="button"
                    accessibilityLabel="Add a song"
                  >
                    <Plus color={colors.amber.light} size={20} strokeWidth={2} />
                    <Text className="flex-1 font-sans-medium text-sm text-cream">Add a song</Text>
                  </AnimatedPressable>
                  {d.spotifyLinked ? (
                    <AnimatedPressable
                      onPress={() => d.router.push('/(tabs)/settings')}
                      className="flex-row items-center gap-3 rounded-lg border border-wood-600/50 bg-wood-800/35 px-4 py-3.5 active:opacity-90"
                      accessibilityRole="button"
                      accessibilityLabel="Spotify connected, open Settings"
                    >
                      <Link2 color={colors.amber.light} size={20} strokeWidth={2} />
                      <Text className="flex-1 font-sans-medium text-sm text-cream">Spotify · Connected</Text>
                      <ChevronRight color={colors.amber.light} size={20} strokeWidth={2} />
                    </AnimatedPressable>
                  ) : (
                    <AnimatedPressable
                      onPress={d.onConnectSpotify}
                      disabled={d.spotifyBusy}
                      className="flex-row items-center gap-3 rounded-lg border border-wood-600/50 bg-wood-800/35 px-4 py-3.5 active:opacity-90 disabled:opacity-50"
                      accessibilityRole="button"
                      accessibilityLabel="Connect to Spotify"
                    >
                      <Link2 color={colors.amber.light} size={20} strokeWidth={2} />
                      <Text className="flex-1 font-sans-medium text-sm text-cream">
                        {d.spotifyBusy ? 'Connecting…' : 'Connect to Spotify'}
                      </Text>
                    </AnimatedPressable>
                  )}
                </View>
              </View>
            </View>
          ) : d.homePracticeMode === 'plan' && d.practicePlanLoading ? (
            <TodaysPlanCardLoading />
          ) : d.homePracticeMode === 'plan' && d.practicePlan?.slots?.length ? (
            <TodaysPlanCard
              plan={d.practicePlan}
              sessionMinutes={d.recommendedMinutes}
              currentSlotIndex={d.displayedPlanSlotIndex}
              onStart={() => void d.onStartPracticePlan()}
              busy={d.planStartBusy}
              errorText={d.practicePlanStartError}
              mode="preview"
              onRegenerate={d.onRegeneratePracticePlan}
              regenerateBusy={d.regenerateBusy}
            />
          ) : (d.homePracticeMode === 'single' || d.suggestion.kind === 'cold_start') &&
            d.songPickerSongs.length > 0 ? (
            <SongPickerCard
              songs={d.songPickerSongs}
              selectedJobId={d.selectedSong?.jobId ?? null}
              focusHint={d.songFocusHint}
              busy={d.songStartBusy}
              errorText={d.songStartError}
              onSelect={d.setSelectedSongJobId}
              onStart={d.onStartSelectedSong}
              onAddSong={d.goAnalyze}
            />
          ) : d.suggestion.kind === 'active_lesson' ? (
            <>
              <View className="mb-6 flex-row items-start justify-between">
                <View className="flex-1 pr-3">
                  <Text className="mb-1 font-serif text-2xl text-cream">{d.suggestion.song.song_title}</Text>
                  {d.suggestion.song.artist ? (
                    <Text className="font-sans text-sm text-amber-light/80">{d.suggestion.song.artist}</Text>
                  ) : null}
                  {d.suggestion.song.section_label ? (
                    <Text className="mt-1 font-sans text-xs text-muted-brown">
                      Section: {d.suggestion.song.section_label}
                    </Text>
                  ) : null}
                </View>
                <DurationBadge minutes={d.recommendedMinutes} />
              </View>
              <View className="mb-6 rounded-xl border border-wood-700 bg-wood-800/60 p-4 shadow-inner-wood">
                <Text className="font-sans text-sm italic leading-relaxed text-cream/90">
                  &ldquo;This song is ready in your workspace — start with Listen, then Study and Play when you&apos;re
                  warmed up.&rdquo;
                </Text>
              </View>
              <Text className="mb-4 font-sans text-xs leading-5 text-muted-brown">
                Full loop: Listen  Study  Slow  Play  Review (with stems). Use Library tab for saved licks only.
              </Text>
              <AnimatedPressable
                onPress={d.goSession}
                haptic="medium"
                className="flex-row items-center justify-center gap-2 self-stretch rounded-xl bg-amber-accent px-8 py-3.5 shadow-md sm:self-start"
                accessibilityRole="button"
                accessibilityLabel="Start session at Listen"
              >
                <Play color={colors.wood[900]} size={20} fill={colors.wood[900]} strokeWidth={0} />
                <Text className="font-sans-medium text-base text-wood-900">Start session</Text>
              </AnimatedPressable>
            </>
          ) : d.suggestion.kind === 'library_saved' ? (
            <>
              <View className="mb-6 flex-row items-start justify-between">
                <View className="flex-1 pr-3">
                  <Text className="mb-1 font-serif text-2xl text-cream">
                    {d.suggestion.latest.song_title?.trim() || 'Saved lick'}
                  </Text>
                  <Text className="font-sans text-sm text-amber-light/80">
                    {d.suggestion.latest.artist?.trim() || 'Your library'}
                  </Text>
                </View>
                <DurationBadge minutes={d.recommendedMinutes} />
              </View>
              <View className="mb-6 rounded-xl border border-wood-700 bg-wood-800/60 p-4 shadow-inner-wood">
                <Text className="font-sans text-sm italic leading-relaxed text-cream/90">
                  &ldquo;
                  {d.suggestion.latest.coach_oneliner?.trim() ||
                    `You have ${d.suggestion.lickCount} saved ${d.suggestion.lickCount === 1 ? 'lick' : 'licks'} — drill the newest or add a full song for stems.`}
                  &rdquo;
                </Text>
              </View>
              {d.drillLatestError ? (
                <Text className="mb-3 font-sans text-sm text-danger">{d.drillLatestError}</Text>
              ) : null}
              <AnimatedPressable
                onPress={() => void d.drillLatestSavedLick()}
                haptic="medium"
                className="mb-3 flex-row items-center justify-center gap-2 self-stretch rounded-xl bg-amber-accent px-8 py-3.5 shadow-md sm:self-start"
                accessibilityRole="button"
                accessibilityLabel="Practice latest saved lick"
              >
                <Play color={colors.wood[900]} size={20} fill={colors.wood[900]} strokeWidth={0} />
                <Text className="font-sans-medium text-base text-wood-900">Start session</Text>
              </AnimatedPressable>
            </>
          ) : d.suggestion.kind === 'ready' ? (
            <>
              <View className="mb-6 flex-row items-start justify-between">
                <View className="flex-1 pr-3">
                  <Text className="mb-1 font-serif text-2xl text-cream">{d.suggestion.song.song_title}</Text>
                  {d.suggestion.song.artist ? (
                    <Text className="font-sans text-sm text-amber-light/80">{d.suggestion.song.artist}</Text>
                  ) : null}
                  {d.suggestion.song.section_label ? (
                    <Text className="mt-1 font-sans text-xs text-muted-brown">
                      Last section: {d.suggestion.song.section_label}
                    </Text>
                  ) : null}
                </View>
                <DurationBadge minutes={d.recommendedMinutes} />
              </View>
              <View className="mb-6 rounded-xl border border-wood-700 bg-wood-800/60 p-4 shadow-inner-wood">
                <Text className="font-sans text-sm italic leading-relaxed text-cream/90">
                  &ldquo;Focus on {d.suggestion.node.label ?? d.suggestion.node.id.replace(/_/g, ' ')} — next review{' '}
                  {d.suggestion.node.next_review_date ?? 'soon'}
                  {d.suggestion.node.interval_days != null ? ` · every ${d.suggestion.node.interval_days}d` : ''}.&rdquo;
                </Text>
              </View>
              <Text className="mb-4 font-sans text-xs leading-5 text-muted-brown">
                Full loop: Listen  Study  Slow  Play  Review (with stems). Use Library tab for saved licks only.
              </Text>
              <AnimatedPressable
                onPress={d.goSession}
                haptic="medium"
                className="flex-row items-center justify-center gap-2 self-stretch rounded-xl bg-amber-accent px-8 py-3.5 shadow-md sm:self-start"
                accessibilityRole="button"
                accessibilityLabel="Start session at Listen"
              >
                <Play color={colors.wood[900]} size={20} fill={colors.wood[900]} strokeWidth={0} />
                <Text className="font-sans-medium text-base text-wood-900">Start session</Text>
              </AnimatedPressable>
            </>
          ) : null}
        </View>
      </WoodGradient>
    </>
  )
}
