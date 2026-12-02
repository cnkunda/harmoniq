import { useCallback, useState, type RefObject } from 'react'
import { Text, View } from 'react-native'

import { ChordsAndLyrics } from '@/components/ChordsAndLyrics'
import { FretboardDiagram } from '@/components/FretboardDiagram'
import { LearnerChordChart } from '@/components/LearnerChordChart'
import { LearnerSoloMelody } from '@/components/LearnerSoloMelody'
import type { SessionStemAndTabHandle } from '@/components/SessionStemAndTab'
import { TheoryCard } from '@/components/TheoryCard'
import { toast } from '@/components/ToastConfig'
import { TranscriberActions } from '@/components/TranscriberActions'
import { StudyTheoryChip } from '@/components/study/StudyTheoryChip'
import type { ProgressionLabel } from '@/src/music/progressionAnalysis'
import type { StudyBar } from '@/src/session/studyDerivations'
import type { FretboardTunerState } from '@/src/session/useFretboardTuner'
import type { TheoryAnnotation } from '@/src/session/useTheoryAnnotation'
import type { LessonJSON, SoloNote } from '@/src/types'
import type { BarScope } from '@/src/types/soloHarmony'
import { shareExportedBlob } from '@/src/utils/exportShare'
import {
  buildFretboardShareUrl,
  type FretboardOverlayMode,
} from '@/src/utils/fretboardShareState'
import { readSectionMusicXml } from '@/src/utils/lessonTabs'

type OrientClip = ReturnType<typeof import('@/src/session/useOrientClip').useOrientClip>
type SelectedNote = { string?: number; fret?: number; midi?: number; technique?: string[] } | null

export type StudyStemContentProps = {
  lesson: LessonJSON | null
  section: Record<string, unknown> | undefined
  soloNotesForFeedback: SoloNote[]
  keyLabel: string
  positionLabel: string
  capoText: string
  degreeRootPitchClass: number | null
  scalePitchClasses: readonly number[]
  currentBar: number
  positionSec: number
  barsData: StudyBar[]
  progressionLabels: ProgressionLabel[]
  theoryAnnotation: TheoryAnnotation | null
  chordPosIndex: number
  onChordPosIndexChange: (index: number) => void
  isLearner: boolean
  isTranscriber: boolean
  effectiveFretboardMode: 'chords' | 'solo' | 'both'
  fretboardMode: 'auto' | 'chords' | 'solo' | 'both'
  onFretboardModeChange: (mode: 'auto' | 'chords' | 'solo' | 'both') => void
  autoFretboardMode: 'chords' | 'solo' | 'both'
  autoFretboardLabel: string | null
  voicingMode: 'full' | 'compact'
  onVoicingModeChange: (mode: 'full' | 'compact') => void
  harmonicContextMode: 'key_context' | 'chord_only' | 'off'
  onHarmonicContextModeChange: (mode: 'key_context' | 'chord_only' | 'off') => void
  selectedNote: SelectedNote
  pulseKey: number
  overlayMode: FretboardOverlayMode
  onOverlayModeChange: (mode: FretboardOverlayMode) => void
  tunerState: FretboardTunerState
  onToggleTune: () => void
  onCalibrateTune: () => void
  orientClip: OrientClip
  orientPanelVisible: boolean
  onToggleOrientPlayback: () => void
  sessionStemRef: RefObject<SessionStemAndTabHandle | null>
  currentChordVoicing: string | null
  barScope: BarScope | null
  onAnnotateBar: (bar: number, text: string) => void
  onOpenChord: (barIdx: number, chord: string) => void
  onSelectNote: (note: { string: number; fret: number; midi: number }) => void
}

export function StudyStemContent({
  lesson,
  section,
  soloNotesForFeedback,
  keyLabel,
  positionLabel,
  capoText,
  degreeRootPitchClass,
  scalePitchClasses,
  currentBar,
  positionSec,
  barsData,
  progressionLabels,
  theoryAnnotation,
  chordPosIndex,
  onChordPosIndexChange,
  isLearner,
  isTranscriber,
  effectiveFretboardMode,
  fretboardMode,
  onFretboardModeChange,
  autoFretboardMode,
  autoFretboardLabel,
  voicingMode,
  onVoicingModeChange,
  harmonicContextMode,
  onHarmonicContextModeChange,
  selectedNote,
  pulseKey,
  overlayMode,
  onOverlayModeChange,
  tunerState,
  onToggleTune,
  onCalibrateTune,
  orientClip,
  orientPanelVisible,
  onToggleOrientPlayback,
  sessionStemRef,
  currentChordVoicing,
  barScope,
  onAnnotateBar,
  onOpenChord,
  onSelectNote,
}: StudyStemContentProps) {
  const [exportBusy, setExportBusy] = useState(false)

  const exportMusicXml = useCallback(async () => {
    const lessonXml = typeof lesson?.musicxml === 'string' ? lesson.musicxml.trim() : ''
    const xml = readSectionMusicXml(section) ?? (lessonXml || null)
    if (!xml) {
      toast.error('No MusicXML is available to export for this section.')
      return
    }
    setExportBusy(true)
    try {
      const base =
        (lesson?.song_title ?? 'harmoniq-score')
          .replace(/[^\w.\-()+ ]+/g, '_')
          .slice(0, 80) || 'harmoniq-score'
      await shareExportedBlob({
        blob: new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml' }),
        mimeType: 'application/vnd.recordare.musicxml+xml',
        contentDisposition: `attachment; filename="${base}.musicxml"`,
        fallbackBase: base,
        dialogTitle: 'Export MusicXML',
      })
      toast.success('MusicXML exported.')
    } catch (e) {
      toast.error(`Export failed: ${e instanceof Error ? e.message : 'unknown error'}`)
    } finally {
      setExportBusy(false)
    }
  }, [lesson?.musicxml, lesson?.song_title, section])

  const printScore = useCallback(() => {
    const surface = sessionStemRef.current?.getTabSurface()
    if (!surface) {
      toast.error('Score is not ready to print yet.')
      return
    }
    try {
      surface.printScore()
    } catch (e) {
      toast.error(`Print failed: ${e instanceof Error ? e.message : 'unknown error'}`)
    }
  }, [sessionStemRef])

  const copyShareLink = () => {
    if (typeof window === 'undefined') {
      toast.error('Share links are available on web.')
      return
    }
    const url = buildFretboardShareUrl({
      version: 1,
      overlay: overlayMode,
      selected:
        selectedNote?.string != null && selectedNote?.fret != null
          ? { string: Math.round(selectedNote.string), fret: Math.max(0, Math.round(selectedNote.fret)) }
          : null,
      scalePitchClasses: null,
      rootPitchClass: degreeRootPitchClass,
    })
    if (!url) {
      toast.error('Could not build share link.')
      return
    }
    const writer = globalThis.navigator?.clipboard?.writeText?.bind(globalThis.navigator.clipboard)
    if (!writer) {
      toast.error('Clipboard not available in this browser.')
      return
    }
    void writer(url).then(() => toast.success('Study fretboard link copied.'), () => toast.error('Clipboard access blocked.'))
  }

  return (
    <>
      <StudyTheoryChip
        theoryAnnotation={theoryAnnotation}
        isLearner={isLearner}
        chordPosIndex={chordPosIndex}
        onChordPosIndexChange={onChordPosIndexChange}
      />

      <FretboardDiagram
        keyLabel={keyLabel}
        positionLabel={positionLabel}
        capoText={capoText}
        selectedNote={selectedNote}
        pulseKey={pulseKey}
        overlayMode={overlayMode}
        showOverlayControls
        onOverlayModeChange={onOverlayModeChange}
        showCopyShare
        onCopyShareLink={copyShareLink}
        degreeRootPitchClass={degreeRootPitchClass}
        enableKeyboardInput
        showTuneControl
        tuneActive={tunerState.active}
        tuneCalibrating={tunerState.calibrating}
        onToggleTune={onToggleTune}
        onCalibrateTune={onCalibrateTune}
        tunerState={tunerState}
        showOrientControl={orientPanelVisible}
        orientClipUrl={orientClip.url}
        orientAnnotation={orientClip.annotation}
        orientAnnotationSource={orientClip.annotationSource}
        orientIsPlaying={orientClip.isPlaying}
        onToggleOrientPlayback={onToggleOrientPlayback}
        orientError={orientClip.error}
        fretboardMode={fretboardMode}
        onFretboardModeChange={onFretboardModeChange}
        autoMode={autoFretboardMode}
        autoModeLabel={autoFretboardLabel}
        voicingMode={voicingMode}
        onVoicingModeChange={onVoicingModeChange}
        scalePitchClasses={scalePitchClasses}
        voicingLabel={currentChordVoicing ?? undefined}
        harmonicContextMode={harmonicContextMode}
        onHarmonicContextModeChange={onHarmonicContextModeChange}
        onSelectNote={onSelectNote}
      />

      {barScope && barScope.suggested_scales.length > 0 ? (
        <Text className="font-sans text-xs text-muted-brown px-2 mt-1">
          Scale ideas: {barScope.suggested_scales.join(' · ')}
        </Text>
      ) : null}

      {isLearner && (effectiveFretboardMode === 'solo' || effectiveFretboardMode === 'both') ? (
        <LearnerSoloMelody
          notes={soloNotesForFeedback}
          barTimestamps={lesson?.bar_timestamps}
          positionSec={positionSec}
        />
      ) : null}

      <View className="mt-2">
        {isLearner && (effectiveFretboardMode === 'chords' || effectiveFretboardMode === 'both') ? (
          <LearnerChordChart bars={barsData} currentBar={currentBar} />
        ) : isLearner ? null : (
          <ChordsAndLyrics
            bars={barsData}
            currentBar={currentBar}
            bpm={lesson?.tempo ?? 92}
            onBarPress={(bar) => {
              const stamps = lesson?.bar_timestamps
              const t = Array.isArray(stamps) && typeof stamps[bar] === 'number' ? stamps[bar]! : 0
              void (async () => {
                await sessionStemRef.current?.seekTransportToSeconds(t)
                sessionStemRef.current?.scrollMasterBarIntoView(bar)
              })()
            }}
            onBarLongPress={(bar) => {
              const text = `Practice note @ bar ${bar} (${new Date().toLocaleTimeString()})`
              onAnnotateBar(bar, text)
            }}
            onChordTap={(barIdx, chord) => {
              onOpenChord(barIdx, chord)
            }}
            progressionLabels={progressionLabels}
            onProgressionTap={(label) => {
              toast.info(`${label.name}: ${label.description}`)
            }}
            barsPerLine={4}
            label={(section?.label ?? '') as string}
            labelConfidence={(section?.label_confidence as number | null | undefined) ?? null}
          />
        )}
      </View>

      {isTranscriber ? (
        <TranscriberActions
          onPrint={printScore}
          onExport={() => void exportMusicXml()}
          exportBusy={exportBusy}
        />
      ) : null}

      {/* Commit 116: Theory annotation card for current chord */}
      {theoryAnnotation && !isLearner && (
        <View className="mt-2 px-2">
          <TheoryCard
            chordName={theoryAnnotation.chordName}
            chordFunction={theoryAnnotation.chordFunction}
            romanNumeral={theoryAnnotation.romanNumeral}
            rationale={theoryAnnotation.rationale}
          />
        </View>
      )}
    </>
  )
}
