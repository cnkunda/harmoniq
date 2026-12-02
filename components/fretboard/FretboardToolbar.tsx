import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import { HelpCircle, Link, Music } from 'lucide-react-native'

import { CoachSourceLabel } from '@/components/CoachSourceLabel'
import { Pill } from '@/components/Pill'
import type { CoachSource } from '@/src/coach/coachSource'
import { colors } from '@/src/constants/colors'
import {
  CHOICE_CHIP_BASE,
  CHOICE_CHIP_OFF,
  CHOICE_CHIP_ON,
  CHOICE_LABEL_SANS_OFF,
  CHOICE_LABEL_SANS_ON,
  SECTION_EYEBROW_CLASS,
} from '@/src/constants/uiTokens'
import type { FretboardTunerState } from '@/src/session/useFretboardTuner'
import type { FretboardOverlayMode } from '@/src/utils/fretboardShareState'

export type FretboardToolbarProps = {
  keyLabel: string
  capoText: string
  voicingLabel?: string
  onFretboardModeChange?: (mode: 'auto' | 'chords' | 'solo' | 'both') => void
  fretboardMode?: 'auto' | 'chords' | 'solo' | 'both'
  autoModeLabel: string | null
  tuneActive: boolean
  onCalibrateTune?: () => void
  tuneCalibrating: boolean
  onVoicingModeChange?: (mode: 'full' | 'compact') => void
  effectiveMode: 'chords' | 'solo' | 'both'
  voicingMode?: 'full' | 'compact'
  onHarmonicContextModeChange?: (mode: 'key_context' | 'chord_only' | 'off') => void
  harmonicContextMode: 'key_context' | 'chord_only' | 'off'
  showOverlayControls: boolean
  overlayMode: FretboardOverlayMode
  onOverlayModeChange?: (mode: FretboardOverlayMode) => void
  showPitchLadderControl: boolean
  pitchLadderOpen: boolean
  setPitchLadderOpen: (update: (open: boolean) => boolean) => void
  showTuneControl: boolean
  tuneDisabled: boolean
  onToggleTune?: () => void
  showOrientControl: boolean
  orientPanelOpen: boolean
  setOrientPanelOpen: (update: (open: boolean) => boolean) => void
  onToggleOrient?: () => void
  showCopyShare: boolean
  onCopyShareLink?: () => void
  tunerState: FretboardTunerState | null
  orientAnnotation: string | null
  orientAnnotationSource: CoachSource | null
  orientClipUrl: string | null
  orientIsPlaying: boolean
  onToggleOrientPlayback?: () => void
  orientError: string | null
  pitchLadderSlot: ReactNode
}

export function FretboardToolbar({
  keyLabel,
  capoText,
  voicingLabel,
  onFretboardModeChange,
  fretboardMode,
  autoModeLabel,
  tuneActive,
  onCalibrateTune,
  tuneCalibrating,
  onVoicingModeChange,
  effectiveMode,
  voicingMode,
  onHarmonicContextModeChange,
  harmonicContextMode,
  showOverlayControls,
  overlayMode,
  onOverlayModeChange,
  showPitchLadderControl,
  pitchLadderOpen,
  setPitchLadderOpen,
  showTuneControl,
  tuneDisabled,
  onToggleTune,
  showOrientControl,
  orientPanelOpen,
  setOrientPanelOpen,
  onToggleOrient,
  showCopyShare,
  onCopyShareLink,
  tunerState,
  orientAnnotation,
  orientAnnotationSource,
  orientClipUrl,
  orientIsPlaying,
  onToggleOrientPlayback,
  orientError,
  pitchLadderSlot,
}: FretboardToolbarProps) {
  return (
    <>
      <View className="flex-row items-start justify-between gap-5">
        <View className="gap-1" style={{ minWidth: 130 }}>
          <Text className={SECTION_EYEBROW_CLASS}>Position map</Text>
          <View className="flex-row items-baseline gap-2">
            <Text className="font-sans text-base font-semibold text-cream">{keyLabel}</Text>
            {capoText ? (
              <Pill variant="accent" size="xs" className="px-2 py-0.5">
                <Text className="font-sans-medium text-xs text-amber-light">{capoText}</Text>
              </Pill>
            ) : null}
            {voicingLabel ? (
              <Pill variant="accent" size="xs" className="px-2 py-0.5">
                <Text className="text-[9px] font-mono text-amber-light">{voicingLabel}</Text>
              </Pill>
            ) : null}
          </View>
        </View>
        <View className="flex-1 flex-row flex-wrap items-center justify-end gap-1.5">
          {onFretboardModeChange && (
            <View className="flex-row rounded-full border border-wood-600/40 bg-wood-900/50 p-0.5 gap-[2px]">
              {([
                { mode: 'auto' as const, label: 'Auto' },
                { mode: 'chords' as const, label: 'Chord' },
                { mode: 'solo' as const, label: 'Solo' },
                { mode: 'both' as const, label: 'Both' },
              ] as const).map(({ mode, label }) => (
                <Pressable
                  key={mode}
                  onPress={() => onFretboardModeChange(mode)}
                  className={`rounded-full px-4 py-1.5 ${
                    fretboardMode === mode ? 'bg-amber-accent' : ''
                  }`}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: fretboardMode === mode }}
                >
                  <Text className={`font-sans text-xs ${
                    fretboardMode === mode ? 'text-wood-900 font-medium' : 'text-muted-brown'
                  }`}>{label}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {fretboardMode === 'auto' && autoModeLabel ? (
            <Text
              className="font-mono text-[10px] text-amber-light"
              accessibilityLabel={`Auto focus ${autoModeLabel}`}
            >
              {autoModeLabel}
            </Text>
          ) : null}

          {tuneActive && onCalibrateTune ? (
            <Pressable
              onPress={onCalibrateTune}
              className="rounded-full border border-wood-600/40 bg-wood-700/60 px-3 py-1.5"
              accessibilityRole="button"
              accessibilityLabel="Calibrate tuner noise floor"
            >
              <Text className="font-mono text-[10px] text-cream">{tuneCalibrating ? 'Cal…' : 'Cal'}</Text>
            </Pressable>
          ) : null}

          {onVoicingModeChange && (effectiveMode === 'chords' || effectiveMode === 'both') && (
            <>
              <View className="mx-0.5 h-3 w-px bg-wood-600/35" />
              {([
                { mode: 'compact' as const, label: 'Compact' },
                { mode: 'full' as const, label: 'Full' },
              ] as const).map(({ mode, label }) => (
                <Pressable
                  key={mode}
                  onPress={() => onVoicingModeChange(mode)}
                  className={`${CHOICE_CHIP_BASE} ${voicingMode === mode ? CHOICE_CHIP_ON : CHOICE_CHIP_OFF}`}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: voicingMode === mode }}
                >
                  <Text className={voicingMode === mode ? CHOICE_LABEL_SANS_ON : CHOICE_LABEL_SANS_OFF}>{label}</Text>
                </Pressable>
              ))}
            </>
          )}

          {onHarmonicContextModeChange && (
            <>
              {!!onVoicingModeChange && (effectiveMode === 'chords' || effectiveMode === 'both') ? (
                <View className="mx-0.5 h-3 w-px bg-wood-600/35" />
              ) : null}
              <View className="flex-row rounded-full border border-wood-600/40 bg-wood-900/50 p-0.5 gap-[2px]">
                {([
                  { mode: 'key_context' as const, label: 'Key' },
                  { mode: 'chord_only' as const, label: 'Chord' },
                  { mode: 'off' as const, label: 'Off' },
                ] as const).map(({ mode, label }) => (
                  <Pressable
                    key={mode}
                    onPress={() => onHarmonicContextModeChange(mode)}
                    className={`rounded-full px-4 py-1.5 ${
                      harmonicContextMode === mode ? 'bg-amber-accent' : ''
                    }`}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: harmonicContextMode === mode }}
                  >
                    <Text className={`font-sans text-xs ${
                      harmonicContextMode === mode ? 'text-wood-900 font-medium' : 'text-muted-brown'
                    }`}>{label}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {showOverlayControls && (
            <>
              {(!!onVoicingModeChange && (effectiveMode === 'chords' || effectiveMode === 'both'))
                || !!onHarmonicContextModeChange ? (
                <View className="mx-0.5 h-3 w-px bg-wood-600/35" />
              ) : null}
              {([
                { mode: 'off' as const, label: 'Overlay' },
                { mode: 'note_names' as const, label: 'Labels' },
                { mode: 'scale_degrees' as const, label: 'Degrees' },
              ] as const).map(({ mode, label }) => (
                <Pressable
                  key={mode}
                  onPress={() => onOverlayModeChange?.(mode)}
                  disabled={!onOverlayModeChange}
                  className={`${CHOICE_CHIP_BASE} ${overlayMode === mode ? CHOICE_CHIP_ON : CHOICE_CHIP_OFF} ${onOverlayModeChange ? '' : 'opacity-50'}`}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: overlayMode === mode }}
                >
                  <Text className={overlayMode === mode ? CHOICE_LABEL_SANS_ON : CHOICE_LABEL_SANS_OFF}>{label}</Text>
                </Pressable>
              ))}
            </>
          )}

          {showPitchLadderControl ? (
            <Pressable
              onPress={() => setPitchLadderOpen((o) => !o)}
              className={`${CHOICE_CHIP_BASE} ${pitchLadderOpen ? CHOICE_CHIP_ON : CHOICE_CHIP_OFF}`}
              accessibilityRole="button"
              accessibilityLabel="Show example pitch ladder"
              accessibilityState={{ selected: pitchLadderOpen }}
            >
              <Text className={pitchLadderOpen ? CHOICE_LABEL_SANS_ON : CHOICE_LABEL_SANS_OFF}>Example</Text>
            </Pressable>
          ) : null}

          {(showTuneControl || showOrientControl || showCopyShare) &&
           (!!onFretboardModeChange || !!onVoicingModeChange || showOverlayControls || showPitchLadderControl || tuneActive) ? (
            <View className="mx-0.5 h-[18px] w-px bg-wood-600/25" />
          ) : null}

          {showTuneControl ? (
            <Pressable
              onPress={onToggleTune}
              disabled={tuneDisabled}
              className={`h-[34px] w-[34px] items-center justify-center rounded-full border ${tuneActive ? 'border-success bg-success/25' : 'border-wood-600/45'} ${tuneDisabled ? 'opacity-50' : ''}`}
              accessibilityRole="button"
              accessibilityLabel={tuneActive ? 'Disable fretboard tuner' : 'Enable fretboard tuner'}
            >
              <Music size={16} color={colors.muted.brown} />
            </Pressable>
          ) : null}

          {showOrientControl ? (
            <Pressable
              onPress={() => { setOrientPanelOpen((o) => !o); onToggleOrient?.() }}
              className={`h-[34px] w-[34px] items-center justify-center rounded-full border ${orientPanelOpen ? 'border-amber-accent bg-amber-accent/20' : 'border-wood-600/45'}`}
              accessibilityRole="button"
              accessibilityLabel={orientPanelOpen ? 'Hide technique hint' : 'Show technique hint'}
            >
              <HelpCircle size={16} color={orientPanelOpen ? colors.amber.accent : colors.muted.brown} />
            </Pressable>
          ) : null}

          {showCopyShare ? (
            <Pressable
              onPress={onCopyShareLink}
              disabled={!onCopyShareLink}
              className={`h-[34px] w-[34px] items-center justify-center rounded-full border border-wood-600/45 ${onCopyShareLink ? '' : 'opacity-50'}`}
              accessibilityRole="button"
              accessibilityLabel="Copy share link"
            >
              <Link size={16} color={colors.muted.brown} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {tuneActive && tunerState ? (
        <View className="mt-2 rounded-lg border border-wood-700/50 bg-wood-900/50 px-2.5 py-2">
          <Text className="font-mono text-xs text-cream">
            {tunerState.noteName || '—'} · {typeof tunerState.cents === 'number' ? `${Math.round(tunerState.cents)}¢` : '—'} ·{' '}
            {tunerState.hz != null ? `${tunerState.hz.toFixed(1)} Hz` : 'no pitch'}
          </Text>
          <Text className={`mt-1 font-sans text-xs ${tunerState.inTune ? 'text-success' : 'text-muted-brown'}`}>
            {tunerState.statusText}
          </Text>
        </View>
      ) : null}

      {orientPanelOpen && showOrientControl ? (
        <View className="mt-2 rounded-lg border border-wood-700/50 bg-wood-900/50 px-2.5 py-2">
          <Text className={SECTION_EYEBROW_CLASS}>Technique Hint</Text>
          {orientAnnotation ? (
            <>
              <CoachSourceLabel source={orientAnnotationSource} className="mt-1" />
              <Text className="mt-1 font-sans text-xs text-muted-brown">{orientAnnotation}</Text>
            </>
          ) : null}
          {orientClipUrl ? (
            <Pressable
              onPress={onToggleOrientPlayback}
              className="mt-2 rounded-md border border-wood-600/50 bg-wood-700 items-center justify-center py-2"
              accessibilityRole="button"
              accessibilityLabel={orientIsPlaying ? 'Pause technique clip' : 'Play technique clip'}
            >
              <Text className="font-sans-medium text-xs text-cream">
                {orientIsPlaying ? 'Pause' : 'Play Clip'}
              </Text>
            </Pressable>
          ) : orientError ? (
            <Text className="mt-1 font-sans text-xs text-danger">{orientError}</Text>
          ) : (
            <Text className="mt-1 font-sans text-xs text-muted-brown">
              No technique hint available yet — the clip is still being prepared.
            </Text>
          )}
        </View>
      ) : null}

      {pitchLadderOpen && pitchLadderSlot ? (
        <View className="mt-2">
          <Text className="mb-2 font-sans-medium text-xs uppercase tracking-wide text-muted-brown">
            Example · pitch ladder (Play)
          </Text>
          {pitchLadderSlot}
        </View>
      ) : null}
    </>
  )
}
