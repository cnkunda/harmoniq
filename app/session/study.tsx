import { useFocusEffect } from 'expo-router'
import { useRouter, type Href } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { BookOpen, Ear, Headphones } from 'lucide-react-native'

import { DemoTourCallout } from '@/components/DemoTourCallout'
import { EmptyState } from '@/components/EmptyState'
import type { SessionStemAndTabHandle } from '@/components/SessionStemAndTab'
import { SessionStemAndTab } from '@/components/SessionStemAndTab'
import { Pill } from '@/components/Pill'
import { SessionStepScreen } from '@/components/SessionStepScreen'
import { toast } from '@/components/ToastConfig'
import { StudyCorrectionModals } from '@/components/study/StudyCorrectionModals'
import { StudyStemContent } from '@/components/study/StudyStemContent'
import { TranscriptionUncertaintyBanner } from '@/components/study/TranscriptionUncertaintyBanner'
import { colors } from '@/src/constants/colors'
import { sessionHref } from '@/src/constants/sessionFlow'
import { MusicProvider, useMusicActions, useMusicState } from '@/src/context/MusicContext'
import { getAppPref } from '@/src/db/client'
import { PREF_PREFER_SIMPLER_TABS } from '@/src/db/schema'
import { DEMO_TOUR_CALLOUT, DEMO_TOUR_SUBTITLE } from '@/src/demo/demoSessionTourCopy'
import { useIsDemoLesson } from '@/src/demo/useIsDemoLesson'
import { capoSuggestion, parseKey } from '@/src/music/capoSuggestion'
import { getScalePitchClassesFromKey } from '@/src/music/scales'
import { buildNoteSelectionDetail } from '@/src/music/noteSelectionDetail'
import {
  barScopeForTime,
  findHarmonizedNoteForSelection,
  parseHarmonizedSolo,
  parsePerBarAnalysis,
} from '@/src/music/soloHarmony'
import { techniquesForSelection } from '@/src/music/techniques'
import {
  performanceRoleLabel,
  performanceStyleLabel,
  resolveFretboardMode,
  sectionSoloNotesForMode,
} from '@/src/session/performanceFocus'
import { CHECK_BY_EAR_CUE, sectionNeedsCheckByEar } from '@/src/session/transcriptionConfidence'
import { barIndexForPlaybackSeconds } from '@/src/session/smartScroll'
import {
  applyChordCorrectionsToEvents,
  resolveChordEventIndex,
} from '@/src/session/studyCorrections'
import {
  buildStudyBars,
  deriveProgressionLabels,
  resolveCurrentChordVoicing,
  resolvePositionLabel,
  resolveStudyTabVariant,
  resolveTranscriptionWarning,
  type TabVariant,
} from '@/src/session/studyDerivations'
import { useFretboardTuner } from '@/src/session/useFretboardTuner'
import { useOrientClip } from '@/src/session/useOrientClip'
import type { PlaybackTickContext } from '@/src/session/useSessionSmartScroll'
import { useStepCoachNarration } from '@/src/session/useStepCoachNarration'
import { useTheoryAnnotation } from '@/src/session/useTheoryAnnotation'
import { useCorrectionStore } from '@/src/stores/correctionStore'
import { useLessonStore } from '@/src/stores/lessonStore'
import { useOutputTierStore } from '@/src/stores/outputTierStore'
import { useSessionAnnotationsStore } from '@/src/stores/sessionAnnotationsStore'
import {
  readFretboardShareStateFromLocation,
  type FretboardOverlayMode,
} from '@/src/utils/fretboardShareState'
import { readSectionTabPayloads } from '@/src/utils/lessonTabs'
import type { ChordTimeline, PerformanceProfile, SoloNote, SoloNotes } from '@/src/types'
import type { NoteEventMessage } from '@/types/tabMessage'
import { getLessonWideChordEvents } from '@/src/utils/lessonChordTimeline'

interface TranscriptionValidationMetadata {
  validation?: {
    is_playable: boolean;
    flag_reason?: string | null;
    model_version: string;
    confidence: number;
  };
}

interface LessonSectionWithMusic extends Record<string, unknown> {
  chord_timeline?: ChordTimeline;
  solo_notes?: SoloNotes;
  confidence?: number | null;
  transcription_metadata?: TranscriptionValidationMetadata | null;
  label_confidence?: number | null
  chord_confidence?: number | null
  instrument_confusion?: number | null
}

const DEFAULT_TICK: PlaybackTickContext = {
  positionSec: 0,
  playing: false,
  rate: 1,
  ready: false,
}

export default function StudyScreen() {
  const lesson = useLessonStore((s) => s.lesson)
  const lessonSectionIndex = useLessonStore((s) => s.lessonSectionIndex)
  const section = lesson?.sections?.[lessonSectionIndex] as LessonSectionWithMusic | undefined

  // Extract timeline data for MusicProvider (prefer lesson-wide timeline; merge sections if needed)
  // Use helper to ensure consistent whole-song chord events are provided to MusicProvider
  // so consumers (fretboard, chords UI) update as playback crosses sections.
  const chordEvents = getLessonWideChordEvents(lesson)
  const soloNotesArr = section?.solo_notes?.notes ?? lesson?.solo_notes?.notes ?? null
  const barTimestamps = lesson?.bar_timestamps ?? null

  return (
    <MusicProvider
      chordEvents={chordEvents}
      soloNotes={soloNotesArr}
      barTimestamps={barTimestamps}
    >
      <StudyScreenInner />
    </MusicProvider>
  )
}

function StudyScreenInner() {
  useStepCoachNarration()
  const isDemo = useIsDemoLesson()
  const router = useRouter()
  const musicActions = useMusicActions()
  const musicState = useMusicState()
  const sessionStemRef = useRef<SessionStemAndTabHandle>(null)
  const lesson = useLessonStore((s) => s.lesson)
  const lessonSectionIndex = useLessonStore((s) => s.lessonSectionIndex)
  const outputTier = useOutputTierStore((s) => s.tier)
  const isLearner = outputTier === 'learner'
  const isTranscriber = outputTier === 'transcriber'
  const [tick, setTick] = useState<PlaybackTickContext>(DEFAULT_TICK)
  const [stemRoutingOverride, setStemRoutingOverride] = useState<string | null>(null)
  const [chordPosIndex, setChordPosIndex] = useState(0)
  useEffect(() => {
    setChordPosIndex(0)
  }, [lesson?.job_id])

  // Intelligent fretboard display mode (auto-detect or manual override)
  const [fretboardMode, setFretboardMode] = useState<'auto' | 'chords' | 'solo' | 'both'>('auto')
  const [voicingMode, setVoicingMode] = useState<'full' | 'compact'>('full')

  // Commit 110: chord correction state
  const jobId = lesson?.job_id ?? ''
  const corrections = useCorrectionStore((s) => s.corrections[jobId])
  const [chordModalVisible, setChordModalVisible] = useState(false)
  const [chordModalIndex, setChordModalIndex] = useState(0)
  const [chordModalChord, setChordModalChord] = useState('N')
  // Commit 110: note correction state
  const [noteModalVisible, setNoteModalVisible] = useState(false)
  const [noteModalIndex, setNoteModalIndex] = useState(0)
  const [noteModalPitch, setNoteModalPitch] = useState(60)
  const [noteModalDuration, setNoteModalDuration] = useState(0.5)
  const [noteModalStartTime, setNoteModalStartTime] = useState(0)
  const [noteModalTechnique, setNoteModalTechnique] = useState<string[] | undefined>(undefined)
  const [noteModalString, setNoteModalString] = useState<number | undefined>(undefined)
  const [noteModalFret, setNoteModalFret] = useState<number | undefined>(undefined)

  // Correction-aware chord events for display
  const correctedChordEvents = useMemo(
    () => applyChordCorrectionsToEvents(getLessonWideChordEvents(lesson), corrections),
    [lesson, corrections],
  )

  const orientClip = useOrientClip(lesson?.job_id ?? undefined)

  // Fetch orient clip on mount (lazy — fires once per lesson)
  useEffect(() => {
    if (lesson?.job_id) void orientClip.fetchOrientClip()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson?.job_id])

  const handleStemPlaybackTick = useCallback((ctx: PlaybackTickContext) => {
    setTick(ctx)
    // Drive shared music context state from playback tick
    musicActions.setPosition(ctx.positionSec * 1000)
    musicActions.setPlaying(ctx.playing)
  }, [musicActions])

  // Seed initial chord/notes on mount so fretboard isn't blank before playback starts
  useEffect(() => {
    musicActions.setPosition(0)
    // Only run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const section = lesson?.sections?.[lessonSectionIndex] as LessonSectionWithMusic | undefined
  const showSectionCheckCue = sectionNeedsCheckByEar(section)
  const soloNotesForFeedback = section?.solo_notes?.notes ?? lesson?.solo_notes?.notes ?? []
  const performanceProfile = (section?.performance_profile ?? lesson?.performance_profile ?? null) as PerformanceProfile | null
  const effectiveFretboardMode = resolveFretboardMode(fretboardMode, performanceProfile)
  const sectionSoloNotes = sectionSoloNotesForMode(section, lesson?.solo_notes?.notes ?? null)
  const autoFretboardMode = resolveFretboardMode('auto', performanceProfile, sectionSoloNotes)
  const autoFretboardLabel = [
    performanceRoleLabel(performanceProfile),
    performanceStyleLabel(performanceProfile),
  ]
    .filter((label): label is string => Boolean(label))
    .join(' · ') || null

  const tabs = useMemo(() => readSectionTabPayloads(section), [section])
  const keyLabel = (lesson?.key ?? 'Unknown key').toString()
  const harmonizedSolo = useMemo(
    () => parseHarmonizedSolo(lesson?.harmonized_solo),
    [lesson?.harmonized_solo],
  )
  const perBarAnalysis = useMemo(
    () => parsePerBarAnalysis(lesson?.per_bar_analysis),
    [lesson?.per_bar_analysis],
  )
  const barScope = useMemo(
    () => barScopeForTime(perBarAnalysis, tick.positionSec),
    [perBarAnalysis, tick.positionSec],
  )
  const positionLabel = resolvePositionLabel(section, barScope)
  const capoText = useMemo(() => capoSuggestion(keyLabel, positionLabel), [keyLabel, positionLabel])
  const degreeRootPitchClass = useMemo(() => parseKey(keyLabel)?.semitone ?? null, [keyLabel])
  const scalePitchClasses = useMemo(() => getScalePitchClassesFromKey(keyLabel) ?? [], [keyLabel])
  // Commit B2: Sync scale pitch classes to MusicContext when key changes
  useEffect(() => {
    musicActions.setScalePitchClasses(scalePitchClasses)
  }, [scalePitchClasses, musicActions])
  const currentBar = useMemo(
    () => barIndexForPlaybackSeconds(lesson?.bar_timestamps ?? [], tick.positionSec),
    [lesson?.bar_timestamps, tick.positionSec],
  )

  const sectionKey = `${lesson?.job_id ?? 'no-job'}:${lessonSectionIndex}`
  const setAnnotation = useSessionAnnotationsStore((s) => s.setNote)

  const chordTimelineEvents = getLessonWideChordEvents(lesson) ?? null
  const barsData = useMemo(
    () => buildStudyBars(lesson, chordTimelineEvents),
    [chordTimelineEvents, lesson?.bar_timestamps, lesson?.lyrics_aligned],
  )

  const progressionLabels = useMemo(
    () => deriveProgressionLabels(barsData),
    [barsData],
  )

  const theoryAnnotation = useTheoryAnnotation({
    lesson,
    positionSec: tick.positionSec,
    sectionChordTimeline: section?.chord_timeline,
  })

  const [variant, setVariant] = useState<TabVariant>('full')
  const [selectedNote, setSelectedNote] = useState<{ string?: number; fret?: number; midi?: number; technique?: string[] } | null>(null)
  const [fretPulseKey, setFretPulseKey] = useState(0)
  const [noteModalOpen, setNoteModalOpen] = useState(false)
  const [overlayMode, setOverlayMode] = useState<FretboardOverlayMode>('off')
  const [harmonicContextMode, setHarmonicContextMode] = useState<'key_context' | 'chord_only' | 'off'>('chord_only')
  const [preferSimplerTabs, setPreferSimplerTabs] = useState(false)
  const [transcriptionWarningDismissed, setTranscriptionWarningDismissed] = useState(false)
  const { state: tunerState, toggleTuner, startCalibration } = useFretboardTuner()

  const onTabNoteEvent = useCallback((evt: NoteEventMessage) => {
    setSelectedNote({
      string: evt.string,
      fret: evt.fret,
      midi: evt.midi,
      technique:
        techniquesForSelection(sectionSoloNotes, {
          string: evt.string,
          fret: evt.fret,
          midi: evt.midi,
        }) ?? undefined,
    })
    setFretPulseKey((k) => k + 1)
    if (evt.fromScoreTap) {
      setNoteModalOpen(true)
    }
  }, [sectionSoloNotes])

  const handleFretboardSelectNote = useCallback((note: { string: number; fret: number; midi: number }) => {
    setSelectedNote({
      ...note,
      technique: techniquesForSelection(sectionSoloNotes, note) ?? undefined,
    })
    setFretPulseKey((k) => k + 1)
    setNoteModalOpen(true)
  }, [sectionSoloNotes])

  const noteConfidence = typeof section?.confidence === 'number' ? section.confidence : (lesson?.transcription_confidence ?? null)
  const selectionDetail = useMemo(
    () => buildNoteSelectionDetail(keyLabel, selectedNote, musicState.currentChord, noteConfidence, {
      note: findHarmonizedNoteForSelection(harmonizedSolo, perBarAnalysis, {
        midi: selectedNote?.midi,
        timeSec: tick.positionSec,
      }),
    }),
    [keyLabel, selectedNote, musicState.currentChord, noteConfidence, harmonizedSolo, perBarAnalysis, tick.positionSec],
  )

  const currentChordVoicing = useMemo(
    () => resolveCurrentChordVoicing({
      currentBar,
      chordEvents: chordTimelineEvents,
      barTimestamps: lesson?.bar_timestamps,
    }),
    [currentBar, chordTimelineEvents, lesson?.bar_timestamps],
  )

  const transcriptionConfidence = lesson?.transcription_confidence
  const sectionConfidence = typeof section?.confidence === 'number' ? section.confidence : 1.0
  const hasValidationFlag = !!(section?.transcription_metadata?.validation?.flag_reason)
  const showTranscriptionWarning = resolveTranscriptionWarning({
    transcriptionConfidence,
    sectionConfidence,
    hasValidationFlag,
    dismissed: transcriptionWarningDismissed,
  })

  useFocusEffect(
    useCallback(() => {
      void getAppPref(PREF_PREFER_SIMPLER_TABS).then((v) => setPreferSimplerTabs(v === '1'))
    }, []),
  )

  useEffect(() => {
    setTranscriptionWarningDismissed(false)
  }, [lesson?.job_id, lessonSectionIndex])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const shared = readFretboardShareStateFromLocation()
    if (!shared) return
    setOverlayMode(shared.overlay)
    if (shared.selected) {
      const note = {
        string: shared.selected.string,
        fret: shared.selected.fret,
        midi: Number.NaN,
      }
      setSelectedNote(note)
      setFretPulseKey((k) => k + 1)
    }
  }, [])

  useEffect(() => {
    setVariant(resolveStudyTabVariant({
      preferSimplerTabs,
      transcriptionConfidence: lesson?.transcription_confidence,
      tabs,
    }))
  }, [
    lesson?.job_id,
    lesson?.transcription_confidence,
    lessonSectionIndex,
    preferSimplerTabs,
    tabs.alt,
    tabs.full,
    tabs.skeleton,
  ])

  const toggleFretboardTuner = useCallback(() => {
    void toggleTuner().catch((e) => {
      const message = e instanceof Error ? e.message : String(e)
      toast.error(message === 'MIC_PERMISSION_DENIED' ? 'Microphone permission is required for tuning.' : message)
    })
  }, [toggleTuner])

  // Orient clip playback handler (delegated to hook)
  const handleToggleOrientPlayback = orientClip.togglePlayback

  // Show orient hint panel even when clip failed to load — honest empty state is fine.
  const orientPanelVisible = Boolean(orientClip.url || orientClip.annotation || orientClip.isLoading)

  const handleOpenChord = useCallback((barIdx: number, chord: string) => {
    const idx = resolveChordEventIndex(barIdx, lesson?.bar_timestamps, correctedChordEvents)
    setChordModalIndex(idx)
    setChordModalChord(chord)
    setChordModalVisible(true)
  }, [correctedChordEvents, lesson?.bar_timestamps])

  const handleAnnotateBar = useCallback((bar: number, text: string) => {
    setAnnotation(sectionKey, bar, text)
  }, [sectionKey, setAnnotation])

  return (
    <SessionStepScreen
      title="Study"
      phaseEyebrow="Isolate phase"
      subtitle={
        isDemo
          ? DEMO_TOUR_SUBTITLE.study
          : 'Stems, lyrics, capo hint, and an interactive fretboard. Scroll to the tab and tap a note for fingerings and scale context.'
      }
      showBack
      onBack={() => router.back()}
      showNext
      nextLabel="Next: Slow"
      onNext={() => router.push(sessionHref('slow'))}
    >
      {isDemo ? <DemoTourCallout>{DEMO_TOUR_CALLOUT.study}</DemoTourCallout> : null}

      {/* Commit 163: Listen shortcut — full-song listening is opt-in, not a mandatory step. */}
      <Pill
        onPress={() => router.push(sessionHref('listen'))}
        accessibilityLabel="Open full Listen screen"
        icon={<Headphones size={14} color={colors.amber.accent} />}
        textClassName="text-cream"
        className="mb-3 self-start"
      >
        Listen
      </Pill>

      <Pill
        onPress={() => router.push(`/(tabs)/jam?fromLesson=1&sectionIndex=${lessonSectionIndex}` as Href)}
        accessibilityLabel="Jam over this lesson section"
        textClassName="text-cream"
        className="mb-3 self-start"
      >
        Jam this section
      </Pill>

      {showSectionCheckCue ? (
        <View
          testID="study-check-by-ear-cue"
          accessible
          accessibilityRole="text"
          accessibilityLabel={CHECK_BY_EAR_CUE}
          className="mx-4 mb-3 flex-row items-center gap-2 rounded-xl border border-amber-accent/40 bg-amber-accent/10 px-3 py-2"
        >
          <Ear size={14} color={colors.amber.accent} />
          <Text className="flex-1 font-sans text-xs text-cream">{CHECK_BY_EAR_CUE}</Text>
        </View>
      ) : null}

      {!lesson ? (
        <EmptyState
          Icon={BookOpen}
          heading="No song loaded for the Study step"
          subtext="Start from the Home tab to add and analyze a song."
        />
      ) : (
        <>
      {showTranscriptionWarning && (
        <TranscriptionUncertaintyBanner
          stems={lesson?.stems}
          stemRoutingOverride={stemRoutingOverride}
          onStemRoutingOverrideChange={setStemRoutingOverride}
          onDismiss={() => setTranscriptionWarningDismissed(true)}
          onSlowDown={() => {
            setTranscriptionWarningDismissed(true)
            sessionStemRef.current?.getTabSurface()?.setPlaybackRate(0.5)
          }}
        />
      )}

      <SessionStemAndTab
        ref={sessionStemRef}
        tabRenderPreset="light"
        tabVariant={variant}
        showScore={!isLearner}
        onPlaybackTick={handleStemPlaybackTick}
        onNoteEvent={onTabNoteEvent}
        onTabError={(message) => toast.error(`Score error: ${message}`)}
        onTabVariantChange={setVariant}
        tabFrameClassName="mt-2 min-h-[328px] w-full px-2"
        insertBetweenStemAndTab={
          <StudyStemContent
            lesson={lesson}
            section={section}
            soloNotesForFeedback={soloNotesForFeedback}
            keyLabel={keyLabel}
            positionLabel={positionLabel}
            capoText={capoText}
            degreeRootPitchClass={degreeRootPitchClass}
            scalePitchClasses={scalePitchClasses}
            currentBar={currentBar}
            positionSec={tick.positionSec}
            barsData={barsData}
            progressionLabels={progressionLabels}
            theoryAnnotation={theoryAnnotation}
            chordPosIndex={chordPosIndex}
            onChordPosIndexChange={setChordPosIndex}
            isLearner={isLearner}
            isTranscriber={isTranscriber}
            effectiveFretboardMode={effectiveFretboardMode}
            fretboardMode={fretboardMode}
            onFretboardModeChange={setFretboardMode}
            autoFretboardMode={autoFretboardMode}
            autoFretboardLabel={autoFretboardLabel}
            voicingMode={voicingMode}
            onVoicingModeChange={setVoicingMode}
            harmonicContextMode={harmonicContextMode}
            onHarmonicContextModeChange={setHarmonicContextMode}
            selectedNote={selectedNote}
            pulseKey={fretPulseKey}
            overlayMode={overlayMode}
            onOverlayModeChange={setOverlayMode}
            tunerState={tunerState}
            onToggleTune={toggleFretboardTuner}
            onCalibrateTune={startCalibration}
            orientClip={orientClip}
            orientPanelVisible={orientPanelVisible}
            onToggleOrientPlayback={handleToggleOrientPlayback}
            sessionStemRef={sessionStemRef}
            currentChordVoicing={currentChordVoicing}
            barScope={barScope}
            onAnnotateBar={handleAnnotateBar}
            onOpenChord={handleOpenChord}
            onSelectNote={handleFretboardSelectNote}
          />
        }
      />

      <StudyCorrectionModals
        lesson={lesson}
        sectionIndex={lessonSectionIndex}
        jobId={jobId}
        isDemo={isDemo}
        soloNotesForFeedback={soloNotesForFeedback}
        selectedNote={selectedNote}
        positionSec={tick.positionSec}
        correctedChordEvents={correctedChordEvents}
        selectionDetail={selectionDetail}
        currentChordVoicing={currentChordVoicing}
        noteDetailOpen={noteModalOpen}
        onCloseNoteDetail={() => setNoteModalOpen(false)}
        chordModalVisible={chordModalVisible}
        chordModalIndex={chordModalIndex}
        chordModalChord={chordModalChord}
        onCloseChordModal={() => setChordModalVisible(false)}
        noteModalVisible={noteModalVisible}
        noteModalIndex={noteModalIndex}
        noteModalPitch={noteModalPitch}
        noteModalDuration={noteModalDuration}
        noteModalStartTime={noteModalStartTime}
        noteModalTechnique={noteModalTechnique}
        noteModalString={noteModalString}
        noteModalFret={noteModalFret}
        onOpenNoteCorrection={(p) => {
          setNoteModalIndex(p.index)
          setNoteModalPitch(p.pitch)
          setNoteModalDuration(p.duration)
          setNoteModalStartTime(p.startTime)
          setNoteModalTechnique(p.technique)
          setNoteModalString(p.string)
          setNoteModalFret(p.fret)
          setNoteModalVisible(true)
        }}
        onCloseNoteCorrection={() => setNoteModalVisible(false)}
      />
        </>
      )}
    </SessionStepScreen>
  )
}
