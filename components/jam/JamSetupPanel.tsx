import { ActivityIndicator, ScrollView, Text, TextInput, View } from 'react-native'

import { AnimatedPressable } from '@/components/AnimatedPressable'
import { BACKING_TRACKS } from '@/src/constants/backingTracks'
import { colors } from '@/src/constants/colors'
import {
  JAM_BPM_PRESETS,
  JAM_DURATION_PRESETS,
  JAM_STYLES,
  KEY_ROOTS,
} from '@/src/jam/jamSetupOptions'
import { PROGRESSION_PRESETS } from '@/src/jam/progression'
import type { JamSession } from '@/components/jam/useJamSession'

export function JamSetupPanel({ session }: { session: JamSession }) {
  const {
    backingMode, setBackingMode,
    aiBackingPending, busy,
    classicTrackId, setClassicTrackId,
    aiKeyRoot, setAiKeyRoot,
    aiKeyMode, setAiKeyMode,
    aiBpm, setAiBpm,
    aiStyle, setAiStyle,
    aiDurationSec, setAiDurationSec,
    progressionText, setProgressionText,
    aiProgression,
  } = session

  return (
    <View className="mb-3 gap-3">
      {/* Backing Source Section */}
      <View className="gap-1">
        <Text className="font-sans-medium text-xs uppercase tracking-wider text-amber-light">
          Backing Source
        </Text>
        <View className="mt-1 gap-2">
          <AnimatedPressable
            onPress={() => setBackingMode('classic')}
            haptic="light"
            disabled={busy}
            className={`flex-row items-center justify-between rounded-xl border p-4 ${
              backingMode === 'classic'
                ? 'border-amber-accent/40 bg-amber-accent/10'
                : 'border-wood-700/50 bg-wood-800/40'
            }`}
          >
            <View className="flex-1 pr-2">
              <Text className={`font-sans text-sm ${backingMode === 'classic' ? 'text-amber-light' : 'text-cream'}`}>
                Offline loop (bundled MP3)
              </Text>
              <Text className="mt-0.5 font-sans text-xs text-muted-light">
                Works fully offline — no practice server required
              </Text>
            </View>
          </AnimatedPressable>
          <AnimatedPressable
            onPress={() => setBackingMode('ai')}
            haptic="light"
            disabled={busy}
            className={`flex-row items-center justify-between rounded-xl border p-4 ${
              backingMode === 'ai'
                ? 'border-amber-accent/40 bg-amber-accent/10'
                : 'border-wood-700/50 bg-wood-800/40'
            }`}
          >
            <View className="flex-1 pr-2">
              <Text className={`font-sans text-sm ${backingMode === 'ai' ? 'text-amber-light' : 'text-cream'}`}>
                AI instrumental (server)
              </Text>
              <Text className="mt-0.5 font-sans text-xs text-muted-light">
                Generates a fresh bed from the key, tempo, style and progression you choose below
              </Text>
            </View>
            {busy && backingMode === 'ai' ? <ActivityIndicator color={colors.amber.light} /> : null}
          </AnimatedPressable>
        </View>
      </View>

      {/* Loop Style Section */}
      <View className="gap-1">
        <Text className="font-sans-medium text-xs uppercase tracking-wider text-amber-light">
          Loop Style
        </Text>
        <Text className="font-sans text-xs text-muted-brown">
          {backingMode === 'ai' ? 'AI template from key / BPM' : 'Bundled MP3 loop'}
        </Text>
        <View className="mt-1 gap-2">
          {BACKING_TRACKS.map((track) => {
            const templateActive = backingMode === 'ai' && classicTrackId === track.id
            const classicActive = backingMode === 'classic' && classicTrackId === track.id
            return (
              <AnimatedPressable
                key={track.id}
                onPress={() => setClassicTrackId(track.id)}
                haptic="light"
                disabled={busy}
                className={`flex-row items-center justify-between rounded-xl border p-4 ${
                  classicActive
                    ? 'border-amber-accent/40 bg-amber-accent/10'
                    : templateActive
                      ? 'border-cream/25 bg-wood-800/60'
                      : 'border-wood-700/50 bg-wood-800/40'
                }`}
              >
                <View className="flex-1 pr-2">
                  <Text className={`font-sans text-sm ${classicActive || templateActive ? 'text-amber-light' : 'text-cream'}`}>
                    {track.label}
                  </Text>
                  {templateActive && backingMode === 'ai' ? (
                    <Text className="mt-0.5 font-sans text-xs text-muted-light">AI template · key / tempo</Text>
                  ) : null}
                </View>
                {track.bpm != null ? (
                  <Text className="font-mono text-xs text-muted-light">{track.bpm} BPM</Text>
                ) : (
                  <Text className="font-mono text-xs text-muted-light">ambient</Text>
                )}
              </AnimatedPressable>
            )
          })}
        </View>
      </View>

      {backingMode === 'ai' ? (
        <View className="gap-1">
          <Text className="font-sans-medium text-xs uppercase tracking-wider text-amber-light">
            Bed settings
          </Text>
          <Text className="font-sans text-xs text-muted-brown">
            Drives the generated bed: key, tempo, style, length, progression.
          </Text>
          <View className="mt-1 gap-3 rounded-xl border border-wood-700/50 bg-wood-800/40 p-3">
            <View>
              <Text className="mb-1.5 font-sans-medium text-sm text-cream">Key</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View className="flex-row gap-1.5">
                  {KEY_ROOTS.map((root) => {
                    const active = aiKeyRoot === root
                    return (
                      <AnimatedPressable
                        key={`key-${root}`}
                        onPress={() => setAiKeyRoot(root)}
                        haptic="light"
                        disabled={busy}
                        className={`rounded-lg border px-3 py-2 ${
                          active ? 'border-amber-accent bg-amber-accent/20' : 'border-wood-600/40 bg-wood-900/40'
                        }`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`Key root ${root}`}
                      >
                        <Text className={`font-mono text-xs ${active ? 'text-cream' : 'text-muted-light'}`}>{root}</Text>
                      </AnimatedPressable>
                    )
                  })}
                </View>
              </ScrollView>
              <View className="mt-1.5 flex-row gap-1.5">
                {(['major', 'minor'] as const).map((mode) => {
                  const active = aiKeyMode === mode
                  return (
                    <AnimatedPressable
                      key={`mode-${mode}`}
                      onPress={() => setAiKeyMode(mode)}
                      haptic="light"
                      disabled={busy}
                      className={`flex-1 rounded-lg border px-3 py-2 ${
                        active ? 'border-amber-accent bg-amber-accent/20' : 'border-wood-600/40 bg-wood-900/40'
                      }`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${mode} mode`}
                    >
                      <Text className={`text-center font-sans text-xs capitalize ${active ? 'text-cream' : 'text-muted-light'}`}>
                        {mode}
                      </Text>
                    </AnimatedPressable>
                  )
                })}
              </View>
            </View>

            <View>
              <Text className="mb-1.5 font-sans-medium text-sm text-cream">Tempo</Text>
              <View className="flex-row flex-wrap gap-1.5">
                {JAM_BPM_PRESETS.map((bpm) => {
                  const active = aiBpm === bpm
                  return (
                    <AnimatedPressable
                      key={`bpm-${bpm}`}
                      onPress={() => setAiBpm(bpm)}
                      haptic="light"
                      disabled={busy}
                      className={`rounded-lg border px-3 py-2 ${
                        active ? 'border-amber-accent bg-amber-accent/20' : 'border-wood-600/40 bg-wood-900/40'
                      }`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${bpm} beats per minute`}
                    >
                      <Text className={`font-mono text-xs ${active ? 'text-cream' : 'text-muted-light'}`}>{bpm}</Text>
                    </AnimatedPressable>
                  )
                })}
              </View>
            </View>

            <View>
              <Text className="mb-1.5 font-sans-medium text-sm text-cream">Style</Text>
              <View className="flex-row flex-wrap gap-1.5">
                {JAM_STYLES.map((style) => {
                  const active = aiStyle === style
                  return (
                    <AnimatedPressable
                      key={`style-${style}`}
                      onPress={() => setAiStyle(style)}
                      haptic="light"
                      disabled={busy}
                      className={`rounded-lg border px-3 py-2 ${
                        active ? 'border-amber-accent bg-amber-accent/20' : 'border-wood-600/40 bg-wood-900/40'
                      }`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${style} style`}
                    >
                      <Text className={`font-sans text-xs capitalize ${active ? 'text-cream' : 'text-muted-light'}`}>{style}</Text>
                    </AnimatedPressable>
                  )
                })}
              </View>
            </View>

            <View>
              <Text className="mb-1.5 font-sans-medium text-sm text-cream">Length</Text>
              <View className="flex-row gap-1.5">
                {JAM_DURATION_PRESETS.map((secs) => {
                  const active = aiDurationSec === secs
                  return (
                    <AnimatedPressable
                      key={`dur-${secs}`}
                      onPress={() => setAiDurationSec(secs)}
                      haptic="light"
                      disabled={busy}
                      className={`flex-1 rounded-lg border px-3 py-2 ${
                        active ? 'border-amber-accent bg-amber-accent/20' : 'border-wood-600/40 bg-wood-900/40'
                      }`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${secs} seconds`}
                    >
                      <Text className={`text-center font-mono text-xs ${active ? 'text-cream' : 'text-muted-light'}`}>{secs}s</Text>
                    </AnimatedPressable>
                  )
                })}
              </View>
            </View>

            <View>
              <Text className="mb-1.5 font-sans-medium text-sm text-cream">Progression (optional)</Text>
              <TextInput
                value={progressionText}
                onChangeText={setProgressionText}
                editable={!busy}
                placeholder="Am F C G"
                placeholderTextColor={colors.muted.brown}
                className="rounded-lg border border-wood-600/40 bg-wood-900/40 px-3 py-2 font-mono text-sm text-cream"
                accessibilityLabel="Chord progression input"
              />
              <View className="mt-1.5 flex-row flex-wrap gap-1.5">
                {PROGRESSION_PRESETS.map((preset) => (
                  <AnimatedPressable
                    key={`prog-${preset.label}`}
                    onPress={() => setProgressionText(preset.text)}
                    haptic="light"
                    disabled={busy}
                    className="rounded-lg border border-wood-600/40 bg-wood-900/40 px-2.5 py-1.5"
                    accessibilityRole="button"
                    accessibilityLabel={`Use ${preset.label} progression`}
                  >
                    <Text className="font-sans text-[10px] text-muted-light">{preset.label}</Text>
                  </AnimatedPressable>
                ))}
                {progressionText ? (
                  <AnimatedPressable
                    onPress={() => setProgressionText('')}
                    haptic="light"
                    disabled={busy}
                    className="rounded-lg border border-danger/40 bg-danger/10 px-2.5 py-1.5"
                    accessibilityRole="button"
                    accessibilityLabel="Clear progression"
                  >
                    <Text className="font-sans text-[10px] text-danger">Clear</Text>
                  </AnimatedPressable>
                ) : null}
              </View>
              {aiProgression.length > 0 ? (
                <View className="mt-1.5 flex-row flex-wrap gap-1">
                  {aiProgression.map((chord, index) => (
                    <View
                      key={`parsed-${chord}-${index}`}
                      className="rounded border border-amber-accent/30 bg-amber-accent/10 px-2 py-0.5"
                    >
                      <Text className="font-mono text-[10px] text-amber-light">{chord}</Text>
                    </View>
                  ))}
                </View>
              ) : progressionText.trim() ? (
                <Text className="mt-1 font-sans text-[10px] text-danger">
                  No valid chords recognized yet.
                </Text>
              ) : null}
            </View>
          </View>
        </View>
      ) : null}
    </View>
  )
}
