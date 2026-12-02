import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Platform, View, type LayoutChangeEvent } from 'react-native'

import { FretboardInfoPanel } from '@/components/fretboard/FretboardInfoPanel'
import { FretboardSvg } from '@/components/fretboard/FretboardSvg'
import { FretboardToolbar } from '@/components/fretboard/FretboardToolbar'
import type { FretboardChordCell, FretboardLastCellResult } from '@/components/fretboard/types'
import type { CoachSource } from '@/src/coach/coachSource'
import { useMusicState } from '@/src/context/MusicContext'
import { chordToFretboardCells, formatChordDisplay } from '@/src/music/chordVoicing'
import {
  buildChordExtensions,
  buildChordNotes,
  buildChordPcSet,
  buildChordPosSet,
  resolveChordFullName,
} from '@/src/music/fretboardChordDisplay'
import { OPEN_MIDI_BY_ROW, inferMidiFromNoteSelection, resolveFretCell } from '@/src/music/fretboardCell'
import { resolveKeyboardSelection } from '@/src/music/fretboardKeyboard'
import { buildSvgCells, computeSvgSize } from '@/src/music/fretboardSvgLayout'
import type { GuitarHand } from '@/src/preferences/guitarHand'
import type { FretboardTunerState } from '@/src/session/useFretboardTuner'
import { useGuitarHandStore } from '@/src/stores/guitarHandStore'
import type { FretboardOverlayMode } from '@/src/utils/fretboardShareState'

export { inferMidiFromNoteSelection, resolveFretCell } from '@/src/music/fretboardCell'
export type { FretboardLastCellResult } from '@/components/fretboard/types'

type FretboardDiagramProps = {
  keyLabel: string
  positionLabel: string
  capoText: string
  selectedNote?: {
    string?: number
    fret?: number
    midi?: number
    technique?: string[]
  } | null
  pulseKey?: number
  scalePitchClasses?: readonly number[] | null
  onSelectNote?: (note: { string: number; fret: number; midi: number }) => void
  lastCellResult?: FretboardLastCellResult | null
  overlayMode?: FretboardOverlayMode
  degreeRootPitchClass?: number | null
  enableKeyboardInput?: boolean
  showOverlayControls?: boolean
  onOverlayModeChange?: (mode: FretboardOverlayMode) => void
  showCopyShare?: boolean
  onCopyShareLink?: () => void
  showTuneControl?: boolean
  tuneActive?: boolean
  tuneDisabled?: boolean
  tuneCalibrating?: boolean
  onToggleTune?: () => void
  onCalibrateTune?: () => void
  tunerState?: FretboardTunerState | null
  showOrientControl?: boolean
  orientActive?: boolean
  onToggleOrient?: () => void
  orientClipUrl?: string | null
  orientAnnotation?: string | null
  orientAnnotationSource?: CoachSource | null
  orientIsPlaying?: boolean
  onToggleOrientPlayback?: () => void
  orientError?: string | null
  /** Warm-up / curriculum: highlight fixed cells (amber vs success rings). Finger 1-4 optional for color coding. */
  fretGuideCells?: ReadonlyArray<{ string: number; fret: number; variant: 'primary' | 'secondary'; finger?: 1 | 2 | 3 | 4 }> | null
  /** Active sequence index for animated warmup exercise highlighting */
  activeGuideIndex?: number | null
  /** Chord shape cells to highlight on the fretboard (for intelligent display). */
  chordCells?: ReadonlyArray<{ string: number; fret: number; interval?: number }> | null
  fretGuideFooterHint?: string | null
  pitchLadderSlot?: ReactNode
  pitchLadderDefaultExpanded?: boolean
  fretboardMode?: 'auto' | 'chords' | 'solo' | 'both'
  onFretboardModeChange?: (mode: 'auto' | 'chords' | 'solo' | 'both') => void
  /** When `fretboardMode` is `auto`, use this section-resolved mode. */
  autoMode?: 'chords' | 'solo' | 'both'
  /** Optional short label shown beside the mode switch (e.g. "Auto · Rhythm"). */
  autoModeLabel?: string | null
  voicingMode?: 'full' | 'compact'
  onVoicingModeChange?: (mode: 'full' | 'compact') => void
  /** Commit B2: Harmonic context overlay mode. */
  harmonicContextMode?: 'key_context' | 'chord_only' | 'off'
  /** Commit B2: Callback when harmonic context mode changes. */
  onHarmonicContextModeChange?: (mode: 'key_context' | 'chord_only' | 'off') => void
  /** Commit B9: Voicing label text (e.g., 'E-shape', 'A-shape barre VII'). */
  voicingLabel?: string
  /** Real-time playback cursor position (string index 0-5). Shows subtle highlight during playback. */
  playbackCursorStringIndex?: number | null
  /** Commit 168: override the persisted playing hand (used by deterministic previews). */
  hand?: GuitarHand
}

export function FretboardDiagram({
  keyLabel,
  capoText,
  selectedNote,
  pulseKey = 0,
  scalePitchClasses = null,
  onSelectNote,
  lastCellResult = null,
  overlayMode = 'off',
  voicingLabel,
  degreeRootPitchClass = null,
  enableKeyboardInput = false,
  showOverlayControls = false,
  onOverlayModeChange,
  showCopyShare = false,
  onCopyShareLink,
  showTuneControl = false,
  tuneActive = false,
  tuneDisabled = false,
  tuneCalibrating = false,
  onToggleTune,
  onCalibrateTune,
  tunerState = null,
  showOrientControl = false,
  onToggleOrient,
  orientClipUrl = null,
  orientAnnotation = null,
  orientAnnotationSource = null,
  orientIsPlaying = false,
  onToggleOrientPlayback,
  orientError = null,
  fretGuideCells = null,
  activeGuideIndex = null,
  chordCells: chordCellsProp = null,
  fretGuideFooterHint = null,
  pitchLadderSlot = null,
  pitchLadderDefaultExpanded,
  fretboardMode,
  onFretboardModeChange,
  autoMode = 'both',
  autoModeLabel = null,
  voicingMode,
  onVoicingModeChange,
  harmonicContextMode = 'chord_only',
  onHarmonicContextModeChange,
  hand: handProp,
}: FretboardDiagramProps) {
  const [pitchLadderOpen, setPitchLadderOpen] = useState(() => pitchLadderDefaultExpanded ?? true)
  const [orientPanelOpen, setOrientPanelOpen] = useState(false)
  const [svgSize, setSvgSize] = useState({ w: 0, h: 0 })

  const storedHand = useGuitarHandStore((s) => s.hand)
  const hand: GuitarHand = handProp ?? storedHand

  // MusicContext integration (optional – graceful fallback if no provider in tree)
  let musicState: { currentChord: string | null; activeNotes: Array<{ string: number; fret: number; midi?: number }> } | null = null
  try {
    musicState = useMusicState()
  } catch {
    // No MusicProvider in tree; that's fine
  }

  const cell = selectedNote ? resolveFretCell(selectedNote) : null
  const selectedTechniques = selectedNote?.technique ?? []
  const flashMidi = selectedNote ? inferMidiFromNoteSelection(selectedNote) : null
  const showPitchLadderControl = pitchLadderSlot != null

  // Derive chord cells: prefer prop, then compute from MusicContext
  const chordCells = useMemo<FretboardChordCell[]>(() => {
    if (chordCellsProp && chordCellsProp.length > 0) return chordCellsProp as FretboardChordCell[]
    if (musicState?.currentChord && musicState.currentChord !== 'N') {
      const cells = chordToFretboardCells(musicState.currentChord, voicingMode ?? 'full', 'low')
      return cells.map(c => ({ string: c.string, fret: c.fret, interval: c.interval }))
    }
    return []
  }, [chordCellsProp, musicState?.currentChord, voicingMode])

  // Chord name from MusicContext or fallback
  const chordName = useMemo(() => {
    if (musicState?.currentChord && musicState.currentChord !== 'N') {
      return formatChordDisplay(musicState.currentChord)
    }
    return null
  }, [musicState?.currentChord])

  const chordNotes = useMemo(
    () => buildChordNotes(musicState?.currentChord, chordCells),
    [musicState?.currentChord, chordCells],
  )

  const chordFullName = useMemo(
    () => resolveChordFullName(musicState?.currentChord),
    [musicState?.currentChord],
  )

  const chordExtensions = useMemo(
    () => buildChordExtensions(musicState?.currentChord),
    [musicState?.currentChord],
  )

  // Active notes from MusicContext or fallback to selectedNote
  const activeNotes = useMemo(() => {
    if (musicState?.activeNotes && musicState.activeNotes.length > 0) {
      return musicState.activeNotes
    }
    return []
  }, [musicState?.activeNotes])

  // Auto resolves to the section's detected role; a manual choice always wins.
  const effectiveMode: 'chords' | 'solo' | 'both' =
    !fretboardMode || fretboardMode === 'auto' ? autoMode : fretboardMode

  // Display mode filtering for SVG rendering
  const showChords = effectiveMode === 'chords' || effectiveMode === 'both'
  const showSoloNotes = effectiveMode === 'solo' || effectiveMode === 'both'

  // Commit B1: dual-view gets modified visuals
  const isEnhancedView = effectiveMode === 'both'

  const chordPcSet = useMemo(
    () => buildChordPcSet(musicState?.currentChord, chordCells),
    [chordCells, musicState?.currentChord],
  )

  // Commit B2: Set of "string-fret" keys occupied by chord circles to avoid double-rendering
  const chordPosSet = useMemo(() => buildChordPosSet(chordCells), [chordCells])

  const onSvgLayout = useCallback((e: LayoutChangeEvent) => {
    setSvgSize(computeSvgSize(e.nativeEvent.layout.width))
  }, [])

  useEffect(() => {
    if (!onSelectNote || !enableKeyboardInput || Platform.OS !== 'web') return
    const handler = (evt: KeyboardEvent) => {
      const target = evt.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      if (evt.ctrlKey || evt.metaKey || evt.altKey) return
      const selection = resolveKeyboardSelection(evt.key, evt.shiftKey)
      if (!selection) return
      evt.preventDefault()
      onSelectNote(selection)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [enableKeyboardInput, onSelectNote])

  const handleCellPress = useCallback((stringIdx: number, fret: number) => {
    if (!onSelectNote) return
    onSelectNote({ string: stringIdx + 1, fret, midi: OPEN_MIDI_BY_ROW[stringIdx]! + fret })
  }, [onSelectNote])

  // Pre-compute SVG cell data for tap targets
  const svgCells = useMemo(() => buildSvgCells(hand), [hand])

  return (
    <View className="mt-3 rounded-xl border border-wood-700/50 bg-wood-800/60 p-3">
      <FretboardToolbar
        keyLabel={keyLabel}
        capoText={capoText}
        voicingLabel={voicingLabel}
        onFretboardModeChange={onFretboardModeChange}
        fretboardMode={fretboardMode}
        autoModeLabel={autoModeLabel}
        tuneActive={tuneActive}
        onCalibrateTune={onCalibrateTune}
        tuneCalibrating={tuneCalibrating}
        onVoicingModeChange={onVoicingModeChange}
        effectiveMode={effectiveMode}
        voicingMode={voicingMode}
        onHarmonicContextModeChange={onHarmonicContextModeChange}
        harmonicContextMode={harmonicContextMode}
        showOverlayControls={showOverlayControls}
        overlayMode={overlayMode}
        onOverlayModeChange={onOverlayModeChange}
        showPitchLadderControl={showPitchLadderControl}
        pitchLadderOpen={pitchLadderOpen}
        setPitchLadderOpen={setPitchLadderOpen}
        showTuneControl={showTuneControl}
        tuneDisabled={tuneDisabled}
        onToggleTune={onToggleTune}
        showOrientControl={showOrientControl}
        orientPanelOpen={orientPanelOpen}
        setOrientPanelOpen={setOrientPanelOpen}
        onToggleOrient={onToggleOrient}
        showCopyShare={showCopyShare}
        onCopyShareLink={onCopyShareLink}
        tunerState={tunerState}
        orientAnnotation={orientAnnotation}
        orientAnnotationSource={orientAnnotationSource}
        orientClipUrl={orientClipUrl}
        orientIsPlaying={orientIsPlaying}
        onToggleOrientPlayback={onToggleOrientPlayback}
        orientError={orientError}
        pitchLadderSlot={pitchLadderSlot}
      />

      {/* SVG Fretboard */}
      <View
        testID="fretboard-diagram"
        onLayout={onSvgLayout}
        className="mt-3 overflow-hidden rounded-lg"
        style={{ width: '100%', height: svgSize.h || 200 }}
      >
        <FretboardSvg
          svgSize={svgSize}
          hand={hand}
          svgCells={svgCells}
          handleCellPress={handleCellPress}
          enableKeyboardInput={enableKeyboardInput}
          cell={cell}
          flashMidi={flashMidi}
          pulseKey={pulseKey}
          fretGuideCells={fretGuideCells}
          activeGuideIndex={activeGuideIndex}
          overlayMode={overlayMode}
          degreeRootPitchClass={degreeRootPitchClass}
          overlays={{
            harmonicContextMode,
            scalePitchClasses,
            activeNotes,
            chordPosSet,
            showChords,
            chordCells,
            isEnhancedView,
            chordPcSet,
            showSoloNotes,
            lastCellResult,
            selectedTechniques,
          }}
        />
      </View>

      <FretboardInfoPanel
        chordName={chordName}
        chordFullName={chordFullName}
        chordNotes={chordNotes}
        chordExtensions={chordExtensions}
        cell={cell}
        pulseKey={pulseKey}
        fretGuideFooterHint={fretGuideFooterHint}
      />
    </View>
  )
}
