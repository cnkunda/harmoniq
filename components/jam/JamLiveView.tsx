import { useEffect } from 'react'
import { Text, View } from 'react-native'
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

import { FretboardDiagram } from '@/components/FretboardDiagram'
import { TabViewport } from '@/components/TabViewport'
import { JAM_REFERENCE_TAB_GP5_BASE64 } from '@/src/jam/jamReferenceTabGp5Base64'
import type { JamSession } from '@/components/jam/useJamSession'

export function JamLiveView({ session }: { session: JamSession }) {
  const pulse = useSharedValue(1)
  useEffect(() => {
    pulse.value = 1
    pulse.value = withRepeat(withTiming(1.12, { duration: 900 }), -1, true)
    return () => {
      cancelAnimation(pulse)
      pulse.value = 1
    }
  }, [pulse])

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
    opacity: 0.5 + (pulse.value - 1) * 3,
  }))

  const {
    scaleLabel,
    topScales,
    phraseCoachLines,
    selectedNote,
    fretPulseKey,
    scalePitchClasses,
    overlayMode,
    setOverlayMode,
    scaleRootPitchClass,
    tunerState,
    toggleFretboardTuner,
    startCalibration,
    copyShareLink,
    jamStemTabRef,
    jamTabExternalAudioSrc,
    onJamTabReady,
    onJamTabError,
    classicTrackDef,
    setSelectedNote,
    setFretPulseKey,
  } = session

  return (
    <View className="min-h-[220px] flex-1 gap-5">
      <View className="items-center gap-2">
        <Animated.View
          style={ringStyle}
          className="h-36 w-36 items-center justify-center rounded-full border-2 border-amber-accent/60"
        >
          <View className="h-28 w-28 items-center justify-center rounded-full border border-amber-accent/30 bg-amber-accent/10">
            <Text className="text-center font-mono text-lg text-amber-accent" numberOfLines={2}>
              {scaleLabel}
            </Text>
          </View>
        </Animated.View>
        <Text className="font-sans text-sm text-muted-brown">Listening… scale hint updates every ~2s</Text>
        {topScales.length > 0 ? (
          <View className="mt-2 w-full max-w-[280px] gap-1.5">
            {topScales.slice(0, 3).map((s, idx) => {
              const barWidth = topScales[0]!.matchScore > 0
                ? (s.matchScore / topScales[0]!.matchScore) * 100
                : 0
              const isTop = idx === 0
              return (
                <View key={s.inferred_mode ?? idx} className="flex-row items-center gap-2">
                  <Text
                    className={`w-28 font-sans text-xs ${
                      isTop ? 'font-medium text-amber-light' : 'text-cream/70'
                    }`}
                    numberOfLines={1}
                  >
                    {s.label}
                  </Text>
                  <View className="h-2 flex-1 rounded-full bg-wood-700/60">
                    <View
                      className="h-full rounded-full bg-amber-accent"
                      style={{ width: `${barWidth}%` }}
                    />
                  </View>
                  <Text className="w-10 text-right font-mono text-[10px] text-muted-brown">
                    {Math.round(s.matchScore * 100)}%
                  </Text>
                </View>
              )
            })}
            {topScales[0]?.matchScore != null && topScales[0]!.matchScore < 0.5 ? (
              <Text className="mt-1 text-center font-sans text-xs italic text-amber-light/80">
                Mixed mode — no clear scale center detected
              </Text>
            ) : null}
          </View>
        ) : null}
        {phraseCoachLines.observation || phraseCoachLines.suggestion ? (
          <View className="mt-1 max-w-[320px] gap-1 px-2">
            {phraseCoachLines.observation ? (
              <Text className="text-center font-sans text-sm leading-snug text-amber-light/95">
                {phraseCoachLines.observation}
              </Text>
            ) : null}
            {phraseCoachLines.suggestion ? (
              <Text className="text-center font-sans text-sm leading-snug text-muted-light">
                {phraseCoachLines.suggestion}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
      <FretboardDiagram
        keyLabel="Jam"
        positionLabel={scaleLabel}
        capoText="Emerald outline = detected scale pitch classes"
        selectedNote={selectedNote}
        pulseKey={fretPulseKey}
        scalePitchClasses={scalePitchClasses}
        overlayMode={overlayMode}
        showOverlayControls
        onOverlayModeChange={setOverlayMode}
        showCopyShare
        onCopyShareLink={copyShareLink}
        degreeRootPitchClass={scaleRootPitchClass}
        enableKeyboardInput
        showTuneControl
        tuneActive={tunerState.active}
        tuneCalibrating={tunerState.calibrating}
        onToggleTune={toggleFretboardTuner}
        onCalibrateTune={startCalibration}
        tunerState={tunerState}
        onSelectNote={(note) => {
          setSelectedNote(note)
          setFretPulseKey((k) => k + 1)
        }}
      />
      {/* Reference Score - only visible while jamming */}
      <View className="mb-4 gap-2">
        <Text className="font-sans-medium text-xs uppercase tracking-wider text-amber-light">Reference score</Text>
        <Text className="font-sans text-xs text-cream/80">
          Highlights follow your detected scale while the backing plays. Cursor syncs to the jam track.
        </Text>
        <View className="mt-4 h-[340px] w-full">
          <TabViewport
            ref={jamStemTabRef}
            gp5Base64={JAM_REFERENCE_TAB_GP5_BASE64}
            audioSrc={jamTabExternalAudioSrc}
            renderPreset="study"
            runtimeDiagnosticsEnabled={false}
            songTitle="Jam reference"
            songArtist={classicTrackDef.label}
            onReady={onJamTabReady}
            onError={onJamTabError}
            style={{ flex: 1, height: '100%', width: '100%' }}
          />
        </View>
      </View>
    </View>
  )
}
