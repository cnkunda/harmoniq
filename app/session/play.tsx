import { useRouter, type Href } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Text, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { Headphones, Mic } from 'lucide-react-native'

import { AnimatedPressable } from '@/components/AnimatedPressable'
import { CoachFeedbackPrompt } from '@/components/CoachFeedbackPrompt'
import { CoachNote } from '@/components/CoachNote'
import { ChordDiagram } from '@/components/ChordDiagram'
import { ChordPositionSelector } from '@/components/ChordPositionSelector'
import { DemoTourCallout } from '@/components/DemoTourCallout'
import { EmptyState } from '@/components/EmptyState'
import { ErrorBanner } from '@/components/ErrorBanner'
import { FretboardDiagram } from '@/components/FretboardDiagram'
import { GhostPlayerControl } from '@/components/GhostPlayerControl'
import { LoopRegionControl } from '@/components/LoopRegionControl'
import { PlayCaptureCard, PlayStemRowScoringCard } from '@/components/play'
import { SessionNoteDetailModal } from '@/components/SessionNoteDetailModal'
import { SessionStemAndTab } from '@/components/SessionStemAndTab'
import { Pill } from '@/components/Pill'
import { SessionStepScreen } from '@/components/SessionStepScreen'
import { speak, stop as stopVoiceCoach } from '@/src/audio/voiceCoach'
import { sessionHref } from '@/src/constants/sessionFlow'
import { getLatestGhostReference } from '@/src/db/client'
import { DEMO_TOUR_CALLOUT, DEMO_TOUR_SUBTITLE } from '@/src/demo/demoSessionTourCopy'
import { useIsDemoLesson } from '@/src/demo/useIsDemoLesson'
import { mapMicPermissionDenied, toErrorBannerProps, type MappedUiError } from '@/src/errors/mapErrorToUi'
import { openHarmoniqAppSettings } from '@/src/errors/openHarmoniqAppSettings'
import { capoSuggestion } from '@/src/music/capoSuggestion'
import { techniquesForSelection } from '@/src/music/techniques'
import { buildNoteSelectionDetail } from '@/src/music/noteSelectionDetail'
import { barRangeToSeconds } from '@/src/music/barLoopBounds'
import { deriveSlowLoopRegion } from '@/src/session/slowLoopRegion'
import { commitPendingGhostTakeIfNeeded } from '@/src/session/commitPendingGhostTake'
import { hitInnerThresholdCents } from '@/src/session/noteAccuracyBeats'
import {
  performanceRoleLabel,
  performanceStyleLabel,
  resolveFretboardMode,
  sectionSoloNotesForMode,
} from '@/src/session/performanceFocus'
import { ghostReferenceToPlaybackUri } from '@/src/session/persistGhostTake'
import { useFretboardTuner } from '@/src/session/useFretboardTuner'
import { useOrientClip } from '@/src/session/useOrientClip'
import { usePlayCapture } from '@/src/session/usePlayCapture'
import { useStepCoachNarration } from '@/src/session/useStepCoachNarration'
import { useMetronomeDefaultOn } from '@/src/settings/useMetronomeDefaultOn'
import { useLessonStore } from '@/src/stores/lessonStore'
import { useOutputTierStore } from '@/src/stores/outputTierStore'
import { useSessionPlayStore } from '@/src/stores/sessionPlayStore'
import { useSessionPrefsStore } from '@/src/stores/sessionPrefsStore'
import { useAppStore } from '@/src/stores/useAppStore'
import { MusicProvider, useMusicActions, useMusicState } from '@/src/context/MusicContext'
import type { PlaybackTickContext } from '@/src/session/useSessionSmartScroll'
import { CENTS_TOLERANCE } from '@/src/utils/practiceConfig'
import type { PerformanceProfile } from '@/src/types'
import type { NoteEventMessage, TabLoopBarRegion } from '@/types/tabMessage'
import * as FileSystem from 'expo-file-system/legacy'
import { getLessonWideChordEvents } from '@/src/utils/lessonChordTimeline'
import { colors } from '@/src/constants/colors'
import { createLogger } from '@/src/utils/logger'

const log = createLogger('[ghost]')
const coachLog = createLogger('[Coach]')

// Stable identity — a new object literal per render re-runs the stem-load
// effect and aborts/restarts audio decoding.
const PLAY_INITIAL_STEM_MUTE: Record<string, boolean> = {
  guitar: true,
  bass: false,
  drums: false,
  vocals: true,
  piano: true,
  other: true,
}

export default function PlayScreen() {
  const lesson = useLessonStore((s) => s.lesson)
  const sectionIndex = useLessonStore((s) => s.lessonSectionIndex)
  const section = lesson?.sections?.[sectionIndex] as Record<string, unknown> | undefined

  // Extract timeline data for MusicProvider (prefer lesson-wide timeline; merge sections if needed)
  // Use helper so UI consumers follow playback across sections without needing per-section logic.
  const chordEvents = getLessonWideChordEvents(lesson)
  const soloNotesArr = (section as any)?.solo_notes?.notes ?? lesson?.solo_notes?.notes ?? null
  const barTimestamps = lesson?.bar_timestamps ?? null

  return (
    <MusicProvider
      chordEvents={chordEvents}
      soloNotes={soloNotesArr}
      barTimestamps={barTimestamps}
    >
      <PlayScreenInner />
    </MusicProvider>
  )
}

function PlayScreenInner() {
  const isDemo = useIsDemoLesson()
  const router = useRouter()
  const musicActions = useMusicActions()
  const musicState = useMusicState()
  const [chordPosIndex, setChordPosIndex] = useState(0)
  const [fretboardMode, setFretboardMode] = useState<'auto' | 'chords' | 'solo' | 'both'>('auto')
  useEffect(() => {
    setChordPosIndex(0)
  }, [musicState?.currentChord])
  const recordingRef = useRef(false)
  const initialMetronomeOn = useMetronomeDefaultOn()
  const lesson = useLessonStore((s) => s.lesson)
  const sectionIndex = useLessonStore((s) => s.lessonSectionIndex)
  const section = lesson?.sections?.[sectionIndex] as Record<string, unknown> | undefined
  const outputTier = useOutputTierStore((s) => s.tier)

  const keyLabel = (lesson?.key ?? 'Unknown key').toString()
  const positionLabel =
    section && typeof section.primary_position === 'string'
      ? section.primary_position
      : 'Tap a note to infer position'
  const capoText = useMemo(() => capoSuggestion(keyLabel, positionLabel), [keyLabel, positionLabel])
  const performanceProfile = (section?.performance_profile ?? lesson?.performance_profile ?? null) as PerformanceProfile | null
  const sectionSoloNotes = sectionSoloNotesForMode(section, lesson?.solo_notes?.notes ?? null)
  const autoFretboardMode = resolveFretboardMode('auto', performanceProfile, sectionSoloNotes)
  const autoFretboardLabel = [performanceRoleLabel(performanceProfile), performanceStyleLabel(performanceProfile)].filter(Boolean).join(' · ') || null

  const sectionsForLoop = (lesson?.sections ?? []) as Array<Record<string, unknown>>
  const barTimestampsForLoop = lesson?.bar_timestamps ?? []
  const beatSec = lesson?.tempo && lesson.tempo > 0 ? 60 / lesson.tempo : 0.5
  const derivedLoop = useMemo(
    () => deriveSlowLoopRegion(section, sectionsForLoop, barTimestampsForLoop, lesson?.tempo),
    [barTimestampsForLoop, lesson?.tempo, section, sectionsForLoop],
  )
  const [loopBars, setLoopBars] = useState<TabLoopBarRegion | null>(null)
  const [loopEnabled, setLoopEnabled] = useState(false)
  const [playbackRate, setPlaybackRate] = useState(1)
  const [countInBars, setCountInBars] = useState(0)

  useEffect(() => {
    if (!derivedLoop) {
      setLoopBars(null)
      return
    }
    setLoopBars({
      startBarIndex: derivedLoop.startBarIndex,
      endBarIndexExclusive: derivedLoop.endBarIndexExclusive,
    })
  }, [derivedLoop?.endBarIndexExclusive, derivedLoop?.startBarIndex, lesson?.job_id, sectionIndex])

  const playbackLoop = useMemo(() => {
    if (loopBars && barTimestampsForLoop.length > 0) {
      const r = barRangeToSeconds(
        barTimestampsForLoop,
        loopBars.startBarIndex,
        loopBars.endBarIndexExclusive,
        beatSec,
      )
      if (r) {
        return {
          startSec: r.startSec,
          endSec: r.endSec,
          label: `Bars ${loopBars.startBarIndex + 1}–${loopBars.endBarIndexExclusive}`,
        }
      }
    }
    if (derivedLoop) {
      return { startSec: derivedLoop.startSec, endSec: derivedLoop.endSec, label: derivedLoop.label }
    }
    return null
  }, [barTimestampsForLoop, beatSec, derivedLoop, loopBars])

  const loopHighlight: TabLoopBarRegion | null =
    loopBars && barTimestampsForLoop.length > 0 ? loopBars : null
  const adaptedCentsTolerance = useAppStore(
    (s) => s.currentSession?.adaptedCentsTolerance ?? CENTS_TOLERANCE,
  )
  const currentStreak = useAppStore((s) => s.currentSession?.currentStreak ?? 0)

  const innerTol = hitInnerThresholdCents(adaptedCentsTolerance)

  const {
    stemTabRef,
    recording,
    recordingWallClockStartedAtMs,
    take,
    status,
    targetMidi,
    nextPreviewMidi,
    centsFromTarget,
    autostopTriggered,
    accuracyBeats,
    beatNoteLabels,
    quickCoachText,
    tabNoteQueue,
    lastFretResult,
    lastWindowResult,
    windowFlashToken,
    startCapture,
    stopCapture,
    onNoteEvent: hookOnNoteEvent,
    playbackTick,
  } = usePlayCapture(lesson?.tempo, playbackRate)

  recordingRef.current = recording
  useStepCoachNarration(() => recordingRef.current)

  useEffect(() => {
    if (recording) stopVoiceCoach()
  }, [recording])

  useEffect(() => {
    if (!quickCoachText?.trim() || recording) return
    speak(quickCoachText.trim())
  }, [quickCoachText, recording])

  const [micError, setMicError] = useState<MappedUiError | null>(null)
  const [selectedNote, setSelectedNote] = useState<{ string?: number; fret?: number; midi?: number; technique?: string[] } | null>(null)
  const [fretPulseKey, setFretPulseKey] = useState(0)
  const [noteModalOpen, setNoteModalOpen] = useState(false)
  const { state: tunerState, toggleTuner, startCalibration } = useFretboardTuner({ disableWhen: recording })

  const activeMicProfile = useSessionPrefsStore((s) => s.activeMicProfile)
  const micNoiseGateRms = useSessionPrefsStore((s) => {
    const id = s.activeMicProfile
    const v = s.calibrationGateRmsByProfile[id]
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null
  })

  const selectionDetail = useMemo(() => buildNoteSelectionDetail(keyLabel, selectedNote, null, null), [keyLabel, selectedNote])

  // Commit 163: orient overlay on Play (Study does the same via fretboard `?` button).
  const orientClip = useOrientClip(lesson?.job_id ?? undefined)
  useEffect(() => {
    if (lesson?.job_id) void orientClip.fetchOrientClip()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson?.job_id])

  const pendingGhostReference = useSessionPlayStore((s) => s.pendingGhostReference)
  const setPendingGhostReference = useSessionPlayStore((s) => s.setPendingGhostReference)

  const [ghostPlaybackUri, setGhostPlaybackUri] = useState<string | null>(null)
  const ghostBlobRevokeRef = useRef<(() => void) | null>(null)
  const [ghostAnchorSecForMix, setGhostAnchorSecForMix] = useState<number | null>(null)
  const [ghostRecordedLabel, setGhostRecordedLabel] = useState<string | null>(null)
  const [playWithGhost, setPlayWithGhost] = useState(false)

  useEffect(() => {
    let alive = true
    async function loadGhost() {
      const jobId = lesson?.job_id?.trim()
      if (!jobId) {
        setGhostPlaybackUri(null)
        setGhostAnchorSecForMix(null)
        setGhostRecordedLabel(null)
        setPlayWithGhost(false)
        return
      }
      try {
        const row = await getLatestGhostReference(jobId, sectionIndex)
        if (!alive) return
        if (!row) {
          setGhostPlaybackUri(null)
          setGhostAnchorSecForMix(null)
          setGhostRecordedLabel(null)
          setPlayWithGhost(false)
          return
        }
        setGhostRecordedLabel(row.date)
        setGhostAnchorSecForMix(row.ghost_anchor_sec ?? 0)
        if (Platform.OS !== 'web' && row.waveform_user_path) {
          const info = await FileSystem.getInfoAsync(row.waveform_user_path)
          if (!info.exists) {
            log.warn('saved ghost file missing — disabling ghost mix', row.waveform_user_path)
            setGhostPlaybackUri(null)
            setPlayWithGhost(false)
            return
          }
        }
        const uri = ghostReferenceToPlaybackUri(row)
        if (ghostBlobRevokeRef.current) {
          ghostBlobRevokeRef.current()
          ghostBlobRevokeRef.current = null
        }
        setGhostPlaybackUri(uri)
        if (uri?.startsWith('blob:')) {
          ghostBlobRevokeRef.current = () => URL.revokeObjectURL(uri)
        }
        setPlayWithGhost(true)
      } catch (e) {
        log.warn('load failed', e)
        if (!alive) return
        setGhostPlaybackUri(null)
        setPlayWithGhost(false)
      }
    }
    void loadGhost()
    return () => {
      alive = false
      if (ghostBlobRevokeRef.current) {
        ghostBlobRevokeRef.current()
        ghostBlobRevokeRef.current = null
      }
    }
  }, [lesson?.job_id, sectionIndex])

  const handleToggleCapture = () => {
    if (!recording) setMicError(null)
    void (recording ? stopCapture('done') : startCapture()).catch((e) => {
      const message = e instanceof Error ? e.message : String(e)
      if (message === 'MIC_PERMISSION_DENIED') {
        setMicError(mapMicPermissionDenied(Platform.OS))
      }
      // status is managed inside the hook; surface permission UX here
      if (message !== 'MIC_PERMISSION_DENIED') {
        setMicError(null)
      }
    })
  }

  const toggleFretboardTuner = () => {
    if (recording) return
    void toggleTuner().catch((e) => {
      const message = e instanceof Error ? e.message : String(e)
      if (message === 'MIC_PERMISSION_DENIED') {
        setMicError(mapMicPermissionDenied(Platform.OS))
      }
    })
  }

  // Drive MusicProvider position from stem playback ticks
  // Combine existing playbackTick (ref update) with music actions
  const combinedPlaybackTick = useCallback((ctx: PlaybackTickContext) => {
    playbackTick(ctx)
    musicActions.setPosition(ctx.positionSec * 1000)
    musicActions.setPlaying(ctx.playing)
  }, [playbackTick, musicActions])

  // Seed initial chord/notes on mount so fretboard isn't blank before playback starts
  useEffect(() => {
    musicActions.setPosition(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
      <SessionStepScreen
        title="Play"
        phaseEyebrow="Apply phase"
        subtitle={
          isDemo
            ? DEMO_TOUR_SUBTITLE.play
            : 'Mute the guitar stem, follow the tab, and capture your take — scoring tracks pitch against each tab note and beat.'
        }
        showBack
        onBack={() => router.back()}
        showNext
        nextLabel="Next: Review"
        onNext={() => {
          void commitPendingGhostTakeIfNeeded({ lesson, sectionIndex }).finally(() =>
            router.push(sessionHref('review')),
          )
        }}
      >
        {!lesson ? (
          <EmptyState
            Icon={Mic}
            heading="No song loaded for the Play step"
            subtext="Start from the Home tab to add and analyze a song."
          />
        ) : null}
        {lesson ? (
        <View className="gap-5">
          {isDemo ? <DemoTourCallout>{DEMO_TOUR_CALLOUT.play}</DemoTourCallout> : null}

          {/* Commit 163: Listen shortcut */}
          <Pill
            onPress={() => router.push(sessionHref('listen'))}
            accessibilityLabel="Open full Listen screen"
            icon={<Headphones size={14} color={colors.amber.accent} />}
            textClassName="text-cream"
            className="self-start"
          >
            Listen
          </Pill>

          <Pill
            onPress={() => router.push(`/(tabs)/jam?fromLesson=1&sectionIndex=${sectionIndex}` as Href)}
            accessibilityLabel="Jam over this lesson section"
            textClassName="text-cream"
            className="self-start"
          >
            Jam this section
          </Pill>

          {typeof __DEV__ !== 'undefined' && __DEV__ ? (
            <Text className="rounded-lg border border-dashed border-wood-600/35 bg-wood-800/40 px-3 py-2 font-mono text-xs text-muted-brown">
              noiseGateThresholdRms ({activeMicProfile}):{' '}
              {micNoiseGateRms != null ? micNoiseGateRms.toFixed(4) : '—'}
            </Text>
          ) : null}

          <View className="rounded-lg border border-wood-600/45 bg-wood-800/40 px-3 py-2">
            <View className="flex-row items-center justify-between gap-3">
              <View className="flex-1">
                <Text className="font-sans-medium text-sm text-cream">Loop this section</Text>
                <Text className="mt-0.5 font-sans text-xs text-muted-brown">
                  {playbackLoop
                    ? `${playbackLoop.label} · ${playbackLoop.startSec.toFixed(2)}s – ${playbackLoop.endSec.toFixed(2)}s`
                    : 'No section loop available'}
                </Text>
              </View>
              <AnimatedPressable
                onPress={() => setLoopEnabled((v) => !v)}
                disabled={!playbackLoop}
                accessibilityRole="button"
                accessibilityState={{ selected: loopEnabled, disabled: !playbackLoop }}
                accessibilityLabel="Toggle section loop"
                className={`rounded-lg border px-3 py-2 ${
                  loopEnabled
                    ? 'border-amber-accent bg-amber-accent/20'
                    : 'border-wood-600/40 bg-wood-900/40'
                } ${!playbackLoop ? 'opacity-40' : ''}`}
              >
                <Text className="font-sans-medium text-xs text-cream">
                  {loopEnabled ? 'Loop on' : 'Loop off'}
                </Text>
              </AnimatedPressable>
            </View>
            {loopEnabled && loopBars && barTimestampsForLoop.length >= 2 ? (
              <View className="mt-2">
                <LoopRegionControl
                  barCount={barTimestampsForLoop.length}
                  value={loopBars}
                  onChange={setLoopBars}
                />
              </View>
            ) : null}
            <View className="mt-2 border-t border-wood-600/30 pt-2">
              <Text className="mb-1.5 font-sans-medium text-xs uppercase tracking-wide text-muted-brown">
                Count-in
              </Text>
              <View className="flex-row gap-1.5">
                {[
                  { label: 'Off', value: 0 },
                  { label: '1 bar', value: 1 },
                  { label: '2 bars', value: 2 },
                ].map(({ label, value }) => {
                  const active = countInBars === value
                  return (
                    <AnimatedPressable
                      key={`count-in-${value}`}
                      onPress={() => setCountInBars(value)}
                      haptic="light"
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`Count-in ${label}`}
                      className={`flex-1 rounded-lg border px-2.5 py-2 ${
                        active
                          ? 'border-amber-accent bg-amber-accent/20'
                          : 'border-wood-600/40 bg-wood-900/40'
                      }`}
                    >
                      <Text className={`text-center font-sans text-xs ${active ? 'text-cream' : 'text-muted-light'}`}>
                        {label}
                      </Text>
                    </AnimatedPressable>
                  )
                })}
              </View>
            </View>
          </View>

          <SessionStemAndTab
            ref={stemTabRef}
            tabRenderPreset="light"
            showScore={outputTier !== 'learner'}
            lessonPlaybackCardVariant="play"
            captureRecording={recording}
            autoLoopRegion={loopEnabled ? playbackLoop : null}
            loopHighlight={loopEnabled ? loopHighlight : null}
            showMixerWithReplacement
            countInBars={countInBars}
            onRateChange={setPlaybackRate}
            playCaptureSlot={(ctx) => (
              <PlayCaptureCard
                {...ctx}
                recording={recording}
                status={status}
                take={take}
                autostopTriggered={autostopTriggered}
                onToggleCapture={handleToggleCapture}
                recordingWallClockStartedAtMs={recordingWallClockStartedAtMs}
              />
            )}
            stemsColumnReplacement={
              <PlayStemRowScoringCard
                currentStreak={currentStreak}
                adaptedCentsTolerance={adaptedCentsTolerance}
                innerToleranceCents={innerTol}
                queue={tabNoteQueue}
                beats={accuracyBeats}
                noteLabels={beatNoteLabels}
                recording={recording}
                centsFromTarget={centsFromTarget}
                targetMidi={targetMidi}
                nextPreviewMidi={nextPreviewMidi}
                windowResult={lastWindowResult}
                windowFlashToken={windowFlashToken}
              />
            }
            initialMetronomeOn={initialMetronomeOn}
            initialStemMuteById={PLAY_INITIAL_STEM_MUTE}
            ghostStemPlaybackUri={ghostPlaybackUri}
            ghostAnchorSec={ghostAnchorSecForMix}
            playGhostWhileRecording={Boolean(playWithGhost && ghostPlaybackUri)}
            tabFrameClassName="mt-2 min-h-[328px] w-full px-2"
            insertBetweenStemAndTab={
              <View className="gap-5">
                {musicState?.currentChord && musicState.currentChord !== 'N' && (
                  <View className="flex-row items-center gap-2 px-2 py-1">
                    <ChordDiagram
                      name={musicState.currentChord}
                      size="sm"
                      positionIndex={chordPosIndex}
                    />
                    <Text className="font-mono text-sm text-cream">
                      {musicState.currentChord}
                    </Text>
                    <ChordPositionSelector
                      chordSymbol={musicState.currentChord}
                      currentIndex={chordPosIndex}
                      onPositionChange={setChordPosIndex}
                    />
                  </View>
                )}
                <View className="w-full min-w-0">
                  <FretboardDiagram
                    keyLabel={keyLabel}
                    positionLabel={positionLabel}
                    capoText={capoText}
                    selectedNote={selectedNote}
                    pulseKey={fretPulseKey}
                    lastCellResult={lastFretResult}
                    enableKeyboardInput
                    showTuneControl
                    tuneActive={tunerState.active}
                    tuneDisabled={recording}
                    tuneCalibrating={tunerState.calibrating}
                    onToggleTune={toggleFretboardTuner}
                    onCalibrateTune={startCalibration}
                    tunerState={tunerState}
                    fretboardMode={fretboardMode}
                    onFretboardModeChange={setFretboardMode}
                    autoMode={autoFretboardMode}
                    autoModeLabel={autoFretboardLabel}
                    showOrientControl
                    orientClipUrl={orientClip.url}
                    orientAnnotation={orientClip.annotation}
                    orientAnnotationSource={orientClip.annotationSource}
                    orientIsPlaying={orientClip.isPlaying}
                    onToggleOrientPlayback={orientClip.togglePlayback}
                    orientError={orientClip.error}
                    onSelectNote={(note) => {
                      setSelectedNote({
                        ...note,
                        technique: techniquesForSelection(sectionSoloNotes, note) ?? undefined,
                      })
                      setFretPulseKey((k) => k + 1)
                      setNoteModalOpen(true)
                    }}
                  />
                </View>
                {quickCoachText ? (
                  <Animated.View entering={FadeIn.duration(320)}>
                    <CoachNote text={quickCoachText} />
                    <CoachFeedbackPrompt
                      focusArea={(section?.coach_note ? section.focus_area as string | null : null) ?? null}
                      onFeedbackSubmitted={(rating: 'helpful' | 'repetitive' | 'neutral' | 'skipped') => {
                        coachLog.debug('feedback submitted:', rating)
                      }}
                    />
                </Animated.View>
              ) : null}
            </View>
          }
          onPlaybackTick={combinedPlaybackTick}
          onNoteEvent={(evt: NoteEventMessage) => {
            hookOnNoteEvent(evt)
            setSelectedNote({
              string: evt.string,
              fret: evt.fret,
              midi: Math.round(evt.midi),
              technique:
                techniquesForSelection(sectionSoloNotes, {
                  string: evt.string,
                  fret: evt.fret,
                  midi: Math.round(evt.midi),
                }) ?? undefined,
            })
            setFretPulseKey((k) => k + 1)
            if (evt.fromScoreTap) {
              setNoteModalOpen(true)
            }
          }}
        />
        <GhostPlayerControl
          playWithGhost={playWithGhost}
          onTogglePlayWithGhost={setPlayWithGhost}
          ghostRecordedAtLabel={ghostRecordedLabel}
          hasGhost={Boolean(ghostPlaybackUri)}
        />
        {take && take.audioBytes.length > 0 ? (
          <View className="rounded-xl border border-wood-600/35 bg-wood-800/40 px-3 py-2">
            <Text className="mb-2 font-sans-medium text-[10px] uppercase tracking-[0.12em] text-muted-brown">
              Ghost reference take
            </Text>
            <View className="flex-row items-center justify-between gap-2">
              <Text className="min-w-0 flex-1 font-sans text-xs text-cream">
                Flag this capture as your ghost reference for this section (saved when you open Review).
              </Text>
              <AnimatedPressable
                accessibilityRole="switch"
                accessibilityState={{ checked: pendingGhostReference }}
                onPress={() => setPendingGhostReference(!pendingGhostReference)}
                className={`rounded-full px-3 py-1.5 ${pendingGhostReference ? 'bg-amber-accent/90' : 'border border-wood-600/50 bg-wood-700/40'}`}
              >
                <Text
                  className={`font-sans-medium text-xs ${pendingGhostReference ? 'text-wood-900' : 'text-muted-brown'}`}
                >
                  {pendingGhostReference ? 'On' : 'Off'}
                </Text>
              </AnimatedPressable>
            </View>
          </View>
        ) : null}
        {micError ? (
          <ErrorBanner
            dismissible={false}
            {...toErrorBannerProps(micError, {
              onRetry: () => setMicError(null),
              onDismiss: () => setMicError(null),
              onOpenSettings: () => {
                void openHarmoniqAppSettings()
                setMicError(null)
              },
              onContinue: () => setMicError(null),
            })}
          />
        ) : null}
        <SessionNoteDetailModal
          detail={selectionDetail}
          visible={noteModalOpen}
          onClose={() => setNoteModalOpen(false)}
        />
        {section ? (
          <Text className="font-mono text-[10px] text-muted-brown">
            Section: {String(section.label ?? 'Section')} {lesson?.key ? `| Key: ${lesson.key}` : ''}
          </Text>
        ) : null}
      </View>
        ) : null}
    </SessionStepScreen>
  )
}
