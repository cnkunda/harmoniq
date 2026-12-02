import { Asset } from 'expo-asset'
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform } from 'react-native'

import { toast } from '@/components/ToastConfig'
import type { JamSummaryStatus } from '@/components/JamSummaryModal'
import {
  ApiError,
  buildPlayerProfileFromSkillNodes,
  loadLearningContextFromPrefs,
  parseTasteProfileJson,
  submitJamScore,
} from '@/src/api/analyze'
import {
  createJamBackingJob,
  getJamBackingJob,
  JAM_BACKING_JOB_POLL_MS,
  resolveJamBackingSource,
  type JamBackingResponseBody,
  type JamBackingSourceInfo,
  type JamPersonaChoice,
  type JamPhraseMetrics,
  type JamSummaryBundle,
} from '@/src/api/jam'
import { emit } from '@/src/analytics/eventBus'
import { BACKING_TRACKS, type BackingTrackDefinition, type BackingTrackId } from '@/src/constants/backingTracks'
import { getAllSkillNodes, getAppPref, insertJamSnapshotRow } from '@/src/db/client'
import { PREF_TASTE_PROFILE_JSON } from '@/src/db/schema'
import { confidenceFromMatchScore, isFinalPlanStep, resolveActivePlanJamSlot, type InferenceConfidence } from '@/src/jam/jamDerivations'
import { prepareJamBackingPlayable } from '@/src/jam/jamBackingPlayable'
import { coachFromPhraseFeatures } from '@/src/jam/jamPhraseCoach'
import { phraseToFeatures } from '@/src/jam/jamPhraseFeatures'
import { createJamPhraseSegmenter } from '@/src/jam/jamPhraseSegmenter'
import { buildJamPracticeHref, resolveJamPracticeTrack } from '@/src/jam/jamPracticeTrack'
import { pickSuggestedClassicFromWeakAreas } from '@/src/jam/jamSuggestedClassic'
import {
  loadJamPersonaChoice,
  requestJamSummary,
  runJamSummary,
  saveJamPersonaChoice,
} from '@/src/jam/jamSummaryRunner'
import { normalizeExternalAudioSrcForTabHarness } from '@/src/jam/normalizeJamTabAudioUri'
import { deriveLessonBed, type LessonBed } from '@/src/jam/lessonBed'
import { parseProgressionInput } from '@/src/jam/progression'
import { createPitchClassHistogram, type BestScaleMatch } from '@/src/jam/pitchClassHistogram'
import { usePitchStream } from '@/src/pitch/usePitchStream'
import { completePracticePlanSlot } from '@/src/session/planProgress'
import { useFretboardTuner } from '@/src/session/useFretboardTuner'
import { useDnaStore } from '@/src/stores/dnaStore'
import { useLessonStore } from '@/src/stores/lessonStore'
import { usePlanStore } from '@/src/stores/planStore'
import {
  buildFretboardShareUrl,
  readFretboardShareStateFromLocation,
  type FretboardOverlayMode,
} from '@/src/utils/fretboardShareState'
import type { AlphaTabSurfaceRef } from '@/types/tabMessage'
import { createLogger } from '@/src/utils/logger'

const log = createLogger('[Jam]')

export const SCALE_UI_INTERVAL_MS = 2000
export const AI_INSTRUMENTAL_TRACK_ID = 'ai-instrumental'

export type BackingMode = 'classic' | 'ai'
export type JamSelectedNote = { string?: number; fret?: number; midi?: number } | null
export type JamSummaryState = {
  status: JamSummaryStatus
  bundle: JamSummaryBundle | null
  coachSummary: string
  phrases: JamPhraseMetrics[]
  track: BackingTrackDefinition | null
} | null
export type JamDiagnostics = {
  inferredScale: string | null
  confidence: 'low' | 'medium' | 'high'
  tags: string[]
  summaryBundle: JamSummaryBundle | null
} | null

export function useJamSession() {
  const router = useRouter()
  const { start: startPitch, stop: stopPitch } = usePitchStream()
  const { state: tunerState, toggleTuner, startCalibration } = useFretboardTuner()

  const [isJamming, setIsJamming] = useState(false)
  const [backingMode, setBackingMode] = useState<BackingMode>('classic')
  const [aiBackingSource, setAiBackingSource] = useState<JamBackingSourceInfo | null>(null)
  const [aiBackingPending, setAiBackingPending] = useState(false)
  const [aiKeyRoot, setAiKeyRoot] = useState<string>('A')
  const [aiKeyMode, setAiKeyMode] = useState<'major' | 'minor'>('minor')
  const [aiBpm, setAiBpm] = useState(70)
  const [aiStyle, setAiStyle] = useState<string>('blues')
  const [aiDurationSec, setAiDurationSec] = useState(16)
  const [progressionText, setProgressionText] = useState('')
  const [lessonBed, setLessonBed] = useState<LessonBed | null>(null)
  const [classicTrackId, setClassicTrackId] = useState<BackingTrackId>(BACKING_TRACKS[0].id)
  const [weakAreas, setWeakAreas] = useState<readonly string[]>([])
  const [scaleLabel, setScaleLabel] = useState('—')
  const [scalePitchClasses, setScalePitchClasses] = useState<readonly number[] | null>(null)
  const [scaleRootPitchClass, setScaleRootPitchClass] = useState<number | null>(null)
  const [topScales, setTopScales] = useState<BestScaleMatch[]>([])
  const [overlayMode, setOverlayMode] = useState<FretboardOverlayMode>('off')
  const [selectedNote, setSelectedNote] = useState<JamSelectedNote>(null)
  const [fretPulseKey, setFretPulseKey] = useState(0)
  const [scaleUiGeneration, setScaleUiGeneration] = useState(0)
  const [jamTabReady, setJamTabReady] = useState(false)
  const [jamTabExternalAudioSrc, setJamTabExternalAudioSrc] = useState<string | null>(null)
  const [webMicBlocked, setWebMicBlocked] = useState(false)
  const [micBannerKey, setMicBannerKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [personaChoice, setPersonaChoice] = useState<JamPersonaChoice>('encouraging')
  const [summaryModal, setSummaryModal] = useState<JamSummaryState>(null)
  const [lastJamDiagnostics, setLastJamDiagnostics] = useState<JamDiagnostics>(null)
  const [phraseCoachLines, setPhraseCoachLines] = useState({ observation: '', suggestion: '' })

  const soundRef = useRef<AudioPlayer | null>(null)
  const jamAiPlaybackReleaseRef = useRef<(() => void) | null>(null)
  const jamBackingJobRef = useRef<string | null>(null)
  const aiBackingMetaRef = useRef<{
    source: 'classic' | 'ai'
    key: string
    bpm: number | null
    progression: string[]
    prompt: string | null
    provider: string | null
    durationMs: number | null
  } | null>(null)
  const jamBackingPollRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastAiPromptRef = useRef<string | null>(null)
  const histogramRef = useRef(createPitchClassHistogram())
  const jamBackingPositionRef = useRef(0)
  const jamBpmRef = useRef<number | null>(null)
  const phraseSegmenterRef = useRef<ReturnType<typeof createJamPhraseSegmenter> | null>(null)
  const accumulatedPhrasesRef = useRef<JamPhraseMetrics[]>([])
  const prevPhraseEndMsRef = useRef<number | null>(null)
  const jamPhraseClockStartRef = useRef<number | null>(null)
  const jamStartedAtRef = useRef<number | null>(null)
  const jamStemTabRef = useRef<AlphaTabSurfaceRef>(null)
  const jamLastStemPlayingRef = useRef(false)
  const lastScaleUiAtRef = useRef(0)
  const lastScaleTintRef = useRef<{ rootMidi: number; intervals: readonly number[] } | null>(null)
  const summaryRunIdRef = useRef(0)

  const classicTrackDef = BACKING_TRACKS.find((t) => t.id === classicTrackId) ?? BACKING_TRACKS[0]!
  const lessonForBed = useLessonStore((s) => s.lesson)
  const lessonSectionIndexForBed = useLessonStore((s) => s.lessonSectionIndex)
  const jamParams = useLocalSearchParams<{
    fromLesson?: string
    sectionIndex?: string
    targetRate?: string
    loopBars?: string
  }>()

  const aiProgression = useMemo(() => parseProgressionInput(progressionText), [progressionText])
  const jamDisplayKey = backingMode === 'ai' ? `${aiKeyRoot} ${aiKeyMode}` : classicTrackDef.key
  const jamDisplayBpm = backingMode === 'ai' ? aiBpm : classicTrackDef.bpm
  jamBpmRef.current = jamDisplayBpm ?? null
  const activeJamTrackSource =
    backingMode === 'ai'
      ? aiBackingPending
        ? 'Generating · bundled loop playing'
        : aiBackingSource?.usedFallback
          ? `Bundled fallback${aiBackingSource.fallbackTrack ? ` · ${aiBackingSource.fallbackTrack}` : ''}`
          : `AI instrumental · ${aiBackingSource?.provider ?? 'server'}`
      : 'Offline loop (bundled)'

  const currentPlan = usePlanStore((s) => s.currentPlan)
  const currentSlotIndex = usePlanStore((s) => s.currentSlotIndex)
  const activePlanJamSlot = useMemo(
    () => resolveActivePlanJamSlot(currentPlan, currentSlotIndex),
    [currentPlan, currentSlotIndex],
  )
  const finalPlanStep = isFinalPlanStep(currentPlan, currentSlotIndex)

  useEffect(() => {
    if (jamParams.fromLesson !== '1' || !lessonForBed) return
    const raw = Number(jamParams.sectionIndex ?? lessonSectionIndexForBed)
    const idx = Number.isFinite(raw) ? Math.max(0, Math.trunc(raw)) : lessonSectionIndexForBed
    const bed = deriveLessonBed(lessonForBed as never, idx)
    setLessonBed(bed)
    setAiKeyRoot(bed.keyRoot)
    setAiKeyMode(bed.keyMode)
    if (bed.bpm != null) setAiBpm(bed.bpm)
    setProgressionText(bed.progression.join(' '))
    setBackingMode('ai')
  }, [jamParams.fromLesson, jamParams.sectionIndex, lessonForBed, lessonSectionIndexForBed])

  useEffect(() => {
    const seg = createJamPhraseSegmenter({
      onPhraseClosed: (phrase) => {
        const f = phraseToFeatures(phrase, jamBpmRef.current)
        const lines = coachFromPhraseFeatures(phrase, f)
        if (!lines.observation && !lines.suggestion) return
        setPhraseCoachLines(lines)
        const pcs = phrase.notes.map((n) => {
          const pc = ((n.midi % 12) + 12) % 12
          return ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][pc]!
        })
        const uniquePcs = [...new Set(pcs)]
        const beatOffsetSec = f.meanBeatOffsetSec
        accumulatedPhrasesRef.current.push({
          duration_ms: Math.max(0, phrase.endTime - phrase.startTime),
          notes_per_second: f.notesPerSecond,
          unique_pitch_classes: f.uniquePitchClasses,
          midi_span: f.midiSpan,
          contour: f.contour,
          beat_offset_mean: beatOffsetSec != null ? beatOffsetSec * 1000 : undefined,
          beat_offset_std:
            f.beatOffsetVarianceSec2 != null ? Math.sqrt(f.beatOffsetVarianceSec2) * 1000 : undefined,
          home_pitch_class: uniquePcs[0] ?? null,
          note_count: phrase.notes.length,
          intonation_cents: f.meanAbsCents,
          start_ms: phrase.startTime,
          end_ms: phrase.endTime,
          backing_start_ms: f.backingStartMs,
          backing_end_ms: f.backingEndMs,
          transition_from: accumulatedPhrasesRef.current.length > 0
            ? accumulatedPhrasesRef.current[accumulatedPhrasesRef.current.length - 1]!.home_pitch_class ?? null
            : null,
          transition_gap_ms:
            prevPhraseEndMsRef.current != null
              ? phrase.startTime - prevPhraseEndMsRef.current
              : undefined,
        })
        prevPhraseEndMsRef.current = phrase.endTime
      },
    })
    phraseSegmenterRef.current = seg
    return () => {
      seg.reset()
      phraseSegmenterRef.current = null
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      getAllSkillNodes(),
      getAppPref(PREF_TASTE_PROFILE_JSON),
      loadLearningContextFromPrefs(),
    ]).then(([nodes, tasteRaw, learningCtx]) => {
      if (cancelled) return
      const taste = parseTasteProfileJson(tasteRaw)
      const profile = buildPlayerProfileFromSkillNodes(nodes, taste, learningCtx)
      const wa = profile?.weak_areas ?? []
      setWeakAreas(wa)
      setClassicTrackId(pickSuggestedClassicFromWeakAreas(wa))
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    loadJamPersonaChoice()
      .then((choice) => {
        if (!cancelled) setPersonaChoice(choice)
      })
      .catch((e) => log.warn('could not load summary persona', e))
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const shared = readFretboardShareStateFromLocation()
    if (!shared) return
    setOverlayMode(shared.overlay)
    setScalePitchClasses(shared.scalePitchClasses ?? null)
    setScaleRootPitchClass(shared.rootPitchClass ?? null)
    if (shared.selected) {
      setSelectedNote({ string: shared.selected.string, fret: shared.selected.fret })
      setFretPulseKey((k) => k + 1)
    }
  }, [])

  useEffect(() => {
    return () => {
      summaryRunIdRef.current += 1
      void stopPitch()
      const s = soundRef.current
      if (s) {
        try {
          s.pause()
          s.remove()
        } catch (e) {
          log.warn('player cleanup failed:', e)
        }
        soundRef.current = null
      }
      jamAiPlaybackReleaseRef.current?.()
      jamAiPlaybackReleaseRef.current = null
      setJamTabExternalAudioSrc(null)
      jamBackingJobRef.current = null
      if (jamBackingPollRef.current != null) clearTimeout(jamBackingPollRef.current)
    }
  }, [stopPitch])

  useEffect(() => {
    if (!isJamming || !jamTabReady) return
    const tab = jamStemTabRef.current
    const cmd = lastScaleTintRef.current
    if (cmd) {
      tab?.highlightScaleDegrees(cmd.rootMidi, [...cmd.intervals])
    } else {
      tab?.clearScaleHighlight()
    }
  }, [isJamming, jamTabReady, scaleUiGeneration])

  const syncJamTabFromPlaybackStatus = useCallback((status: AudioStatus) => {
    if (!status.isLoaded) return
    const tab = jamStemTabRef.current
    tab?.syncPlaybackTimelineMs(status.currentTime * 1000 + 50)
    const playing = Boolean(status.playing)
    if (playing !== jamLastStemPlayingRef.current) {
      jamLastStemPlayingRef.current = playing
      tab?.setStemPlaybackActive(playing)
    }
  }, [])

  const handleJamPlaybackStatus = useCallback(
    (status: AudioStatus) => {
      if (status.isLoaded) {
        jamBackingPositionRef.current = status.currentTime * 1000
      }
      syncJamTabFromPlaybackStatus(status)
    },
    [syncJamTabFromPlaybackStatus],
  )

  const onJamTabError = useCallback((msg: string) => {
    toast.error(msg)
  }, [])

  const onJamTabReady = useCallback(() => {
    setJamTabReady(true)
    const snd = soundRef.current
    if (!snd || !snd.isLoaded) return
    const tab = jamStemTabRef.current
    tab?.syncPlaybackTimelineMs(snd.currentTime * 1000 + 50)
    const playing = snd.playing
    if (playing !== jamLastStemPlayingRef.current) {
      jamLastStemPlayingRef.current = playing
      tab?.setStemPlaybackActive(playing)
    }
  }, [])

  const cancelJamBackingPolling = useCallback(() => {
    jamBackingJobRef.current = null
    if (jamBackingPollRef.current != null) {
      clearTimeout(jamBackingPollRef.current)
      jamBackingPollRef.current = null
    }
  }, [])

  const hotSwapJamBacking = useCallback(
    async (res: JamBackingResponseBody) => {
      const prepared = await prepareJamBackingPlayable(res.audio_base64, res.mime_type)
      const old = soundRef.current
      const oldPos = jamBackingPositionRef.current
      const next = createAudioPlayer({ uri: prepared.uri })
      next.loop = true
      next.volume = 0
      next.addListener('playbackStatusUpdate', handleJamPlaybackStatus)
      try {
        const cap = typeof res.duration_ms === 'number' && res.duration_ms > 0 ? res.duration_ms : oldPos
        await next.seekTo(Math.max(0, Math.min(oldPos, cap)) / 1000)
      } catch {
        /* start from 0 when position restore is unavailable */
      }
      next.play()
      if (old) {
        for (let i = 1; i <= 6; i += 1) {
          const v = i / 6
          old.volume = 1 - v
          next.volume = v
          await new Promise((resolve) => setTimeout(resolve, 100))
        }
        try {
          old.pause()
          old.remove()
        } catch (e) {
          log.warn('old backing cleanup failed:', e)
        }
      }
      jamAiPlaybackReleaseRef.current?.()
      jamAiPlaybackReleaseRef.current = prepared.release
      soundRef.current = next
      setJamTabExternalAudioSrc(normalizeExternalAudioSrcForTabHarness(prepared.uri))
    },
    [handleJamPlaybackStatus],
  )

  const pollJamBackingJob = useCallback(
    async (jobId: string) => {
      const startedAt = Date.now()
      while (jamBackingJobRef.current === jobId && Date.now() - startedAt < 8 * 60 * 1000) {
        await new Promise((resolve) => setTimeout(resolve, JAM_BACKING_JOB_POLL_MS))
        if (jamBackingJobRef.current !== jobId) return
        try {
          const job = await getJamBackingJob(jobId)
          if (job.status === 'complete' && job.result) {
            await hotSwapJamBacking(job.result)
            lastAiPromptRef.current = job.result.prompt_used
            const info = resolveJamBackingSource(job.result)
            aiBackingMetaRef.current = {
              source: info.usedFallback ? 'classic' : 'ai',
              key: `${aiKeyRoot} ${aiKeyMode}`,
              bpm: aiBpm,
              progression: [...aiProgression],
              prompt: job.result.prompt_used,
              provider: info.provider,
              durationMs: job.result.duration_ms ?? null,
            }
            setAiBackingSource(info)
            setAiBackingPending(false)
            return
          }
          if (job.status === 'failed') {
            setAiBackingPending(false)
            aiBackingMetaRef.current = {
              source: 'classic',
              key: `${aiKeyRoot} ${aiKeyMode}`,
              bpm: aiBpm,
              progression: [...aiProgression],
              prompt: null,
              provider: 'bundled',
              durationMs: null,
            }
            setAiBackingSource({ provider: 'bundled', usedFallback: true, fallbackTrack: null })
            toast.info('AI bed unavailable — staying on the bundled loop.')
            return
          }
        } catch {
          /* transient poll failure; keep trying until the deadline */
        }
      }
      setAiBackingPending(false)
    },
    [hotSwapJamBacking],
  )

  useEffect(() => {
    if (!isJamming) {
      setJamTabReady(false)
      jamLastStemPlayingRef.current = false
      jamAiPlaybackReleaseRef.current?.()
      jamAiPlaybackReleaseRef.current = null
      cancelJamBackingPolling()
      setAiBackingPending(false)
    }
  }, [cancelJamBackingPolling, isJamming])

  const beginJamAfterMic = useCallback(async () => {
    await setAudioModeAsync({
      allowsRecording: true,
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: 'duckOthers',
    })

    const pendingUriCleanup: (() => void)[] = []
    let source: number | { uri: string }
    let tabHarnessAudioSrc: string | null = null
    if (backingMode === 'ai') {
      const asset = Asset.fromModule(classicTrackDef.source)
      await asset.downloadAsync()
      const resolved = asset.localUri ?? asset.uri
      if (!resolved) throw new Error('Could not resolve classic backing URL for tab sync.')
      tabHarnessAudioSrc = normalizeExternalAudioSrcForTabHarness(resolved)
      source = Platform.OS === 'web' ? { uri: resolved } : classicTrackDef.source
      lastAiPromptRef.current = null
      aiBackingMetaRef.current = {
        source: 'ai',
        key: `${aiKeyRoot} ${aiKeyMode}`,
        bpm: aiBpm,
        progression: [...aiProgression],
        prompt: null,
        provider: null,
        durationMs: null,
      }
      cancelJamBackingPolling()
      setAiBackingSource({ provider: 'bundled', usedFallback: true, fallbackTrack: null })
      setAiBackingPending(true)
    } else {
      lastAiPromptRef.current = null
      aiBackingMetaRef.current = {
        source: 'classic',
        key: classicTrackDef.key,
        bpm: classicTrackDef.bpm ?? null,
        progression: [],
        prompt: null,
        provider: 'bundled',
        durationMs: null,
      }
      setAiBackingSource(null)
      const asset = Asset.fromModule(classicTrackDef.source)
      await asset.downloadAsync()
      const resolved = asset.localUri ?? asset.uri
      if (!resolved) throw new Error('Could not resolve classic backing URL for tab sync.')
      tabHarnessAudioSrc = normalizeExternalAudioSrcForTabHarness(resolved)
      source = Platform.OS === 'web' ? { uri: resolved } : classicTrackDef.source
    }

    if (tabHarnessAudioSrc) setJamTabExternalAudioSrc(tabHarnessAudioSrc)

    try {
      const sound = createAudioPlayer(source)
      sound.loop = true
      jamAiPlaybackReleaseRef.current = pendingUriCleanup.length > 0 ? pendingUriCleanup[0]! : null
      pendingUriCleanup.length = 0
      soundRef.current = sound
      jamLastStemPlayingRef.current = false
      sound.addListener('playbackStatusUpdate', handleJamPlaybackStatus)
      sound.volume = 1
      sound.play()
      jamStartedAtRef.current = Date.now()
      setIsJamming(true)
      if (backingMode === 'ai') {
        try {
          const created = await createJamBackingJob({
            musical_key: `${aiKeyRoot} ${aiKeyMode}`,
            bpm: aiBpm,
            style_hint: aiStyle,
            duration_secs: aiDurationSec,
            chord_progression: aiProgression,
            weak_areas: [...weakAreas],
          })
          jamBackingJobRef.current = created.job_id
          void pollJamBackingJob(created.job_id)
        } catch {
          setAiBackingPending(false)
          toast.info('AI bed unavailable — using the bundled loop.')
        }
      }
    } catch (err) {
      setJamTabExternalAudioSrc(null)
      for (const fn of pendingUriCleanup) fn()
      pendingUriCleanup.length = 0
      throw err
    }
  }, [
    aiBpm,
    aiDurationSec,
    aiKeyMode,
    aiKeyRoot,
    aiProgression,
    aiStyle,
    backingMode,
    cancelJamBackingPolling,
    classicTrackDef.source,
    handleJamPlaybackStatus,
    pollJamBackingJob,
    weakAreas,
  ])

  const feedScaleReading = useCallback((reading: Parameters<NonNullable<Parameters<typeof startPitch>[0]>>[0]) => {
    histogramRef.current.add(reading)
    const now = Date.now()
    if (now - lastScaleUiAtRef.current < SCALE_UI_INTERVAL_MS) return
    lastScaleUiAtRef.current = now
    const scale = histogramRef.current.getBestScale()
    const candidates = histogramRef.current.getBestScales(3)
    const label = scale ? scale.label : histogramRef.current.getBestLabel()
    setScaleLabel(label)
    setTopScales(candidates)
    setScalePitchClasses(scale?.pitchClasses ?? null)
    setScaleRootPitchClass(scale ? ((Math.round(scale.rootMidi) % 12) + 12) % 12 : null)
    lastScaleTintRef.current = scale ? { rootMidi: scale.rootMidi, intervals: scale.intervals } : null
    setScaleUiGeneration((g) => g + 1)
  }, [])

  const attemptStartJam = useCallback(async () => {
    if (busy || isJamming) return
    summaryRunIdRef.current += 1
    setSummaryModal(null)
    setBusy(true)
    setWebMicBlocked(false)
    phraseSegmenterRef.current?.reset()
    accumulatedPhrasesRef.current = []
    prevPhraseEndMsRef.current = null
    setPhraseCoachLines({ observation: '', suggestion: '' })
    jamPhraseClockStartRef.current = Date.now()
    histogramRef.current = createPitchClassHistogram()
    setScaleLabel('—')
    setScalePitchClasses(null)
    setScaleRootPitchClass(null)
    setTopScales([])
    lastScaleUiAtRef.current = 0
    lastScaleTintRef.current = null
    jamStemTabRef.current?.clearScaleHighlight()

    try {
      await startPitch((reading) => {
        const phraseT0 = jamPhraseClockStartRef.current
        if (phraseT0 != null) {
          phraseSegmenterRef.current?.push(reading, Date.now() - phraseT0, jamBackingPositionRef.current)
        }
        feedScaleReading(reading)
      })
    } catch (e) {
      if (Platform.OS === 'web') {
        setWebMicBlocked(true)
        setMicBannerKey((k) => k + 1)
        setBusy(false)
        return
      }
      const msg = e instanceof Error ? e.message : 'Could not open microphone'
      toast.error(msg)
      setBusy(false)
      return
    }

    try {
      await beginJamAfterMic()
    } catch (e) {
      await stopPitch()
      setJamTabExternalAudioSrc(null)
      jamAiPlaybackReleaseRef.current?.()
      jamAiPlaybackReleaseRef.current = null
      cancelJamBackingPolling()
      setAiBackingPending(false)
      lastAiPromptRef.current = null
      if (e instanceof ApiError) {
        if (e.status === 503) {
          toast.error(
            'AI backing needs a music-generation provider on the practice server. Choose a classic loop or install/configure a provider.',
          )
        } else {
          toast.error(e.message || 'Could not generate backing track')
        }
      } else {
        const msg = e instanceof Error ? e.message : 'Could not start backing track'
        toast.error(msg)
      }
      setBusy(false)
      return
    }

    setBusy(false)
  }, [beginJamAfterMic, busy, feedScaleReading, isJamming, startPitch, stopPitch])

  const stopAndSave = useCallback(async () => {
    if (!isJamming || busy) return
    setBusy(true)

    const started = jamStartedAtRef.current
    const durationSec = started != null ? (Date.now() - started) / 1000 : 0
    const phraseT0 = jamPhraseClockStartRef.current
    if (phraseT0 != null) phraseSegmenterRef.current?.flush(Date.now() - phraseT0)
    jamPhraseClockStartRef.current = null
    jamStartedAtRef.current = null

    await stopPitch()
    cancelJamBackingPolling()
    setAiBackingPending(false)

    const snd = soundRef.current
    soundRef.current = null
    if (snd) {
      try {
        snd.pause()
        snd.remove()
      } catch (e) {
        log.warn('stem stop failed:', e)
      }
    }
    jamLastStemPlayingRef.current = false
    jamStemTabRef.current?.setStemPlaybackActive(false)
    setJamTabExternalAudioSrc(null)

    const hist = histogramRef.current
    const pitchClassWeightMap = hist.toScalePositionMap(durationSec)
    const bestScale = hist.getBestScale()
    const inferred = bestScale ? bestScale.label : hist.getBestLabel()
    const inferredMode = bestScale?.inferred_mode ?? null
    const inferenceConfidence: InferenceConfidence = bestScale
      ? confidenceFromMatchScore(bestScale.matchScore)
      : 'low'
    const localTags: string[] = []
    if (durationSec < 10) localTags.push('signal_short_window')
    if (Object.keys(pitchClassWeightMap).length < 3 && durationSec >= 10) localTags.push('map_sparse')
    if (bestScale && inferenceConfidence === 'high') localTags.push('high_confidence_scale_match')
    histogramRef.current = createPitchClassHistogram()
    setScalePitchClasses(null)
    setScaleRootPitchClass(null)
    lastScaleTintRef.current = null
    lastScaleUiAtRef.current = 0
    jamStemTabRef.current?.clearScaleHighlight()
    const durationSeconds = Math.max(0, Math.floor(durationSec))

    let coachSummary: string
    let mergedPitchMap: Record<string, number>
    let mergedPositionMap: Record<string, number>
    let reliabilityTags: string[] = [...localTags]
    let reliabilityConfidence: 'low' | 'medium' | 'high' = inferenceConfidence
    let reliabilitySignalQuality: number | null = null

    const trackIdForSave = backingMode === 'ai' ? AI_INSTRUMENTAL_TRACK_ID : classicTrackDef.id
    const promptSnap = lastAiPromptRef.current
    const trackLabelForSave =
      backingMode === 'ai'
        ? `AI · ${promptSnap ? `${promptSnap.slice(0, 100)}${promptSnap.length > 100 ? '…' : ''}` : 'instrumental'}`
        : classicTrackDef.label

    try {
      const res = await submitJamScore({
        duration_seconds: durationSeconds,
        pitch_class_weight_map: pitchClassWeightMap,
        position_weight_map: {},
        scale_position_map: pitchClassWeightMap,
        inferred_scale_label: inferred === '—' ? null : inferred,
        inference_confidence: inferenceConfidence,
        inferred_mode: inferredMode,
        track_id: trackIdForSave,
        track_label: trackLabelForSave,
        track_key: jamDisplayKey,
        track_bpm: jamDisplayBpm,
        recording_wav_base64: '',
      })
      coachSummary = res.coach_summary
      mergedPitchMap = {
        ...(res.pitch_class_weight_map ?? {}),
        ...((res.scale_position_map ?? {}) as Record<string, number>),
      }
      mergedPositionMap = { ...(res.position_weight_map ?? {}) }
      reliabilityTags = Array.from(new Set([...(res.reliability_tags ?? []), ...localTags]))
      reliabilityConfidence = res.reliability?.confidence ?? inferenceConfidence
      reliabilitySignalQuality =
        typeof res.reliability?.signal_quality === 'number' && Number.isFinite(res.reliability.signal_quality)
          ? res.reliability.signal_quality
          : null
    } catch {
      coachSummary =
        'Could not reach the practice server. Your jam length and pitch map were still saved on this device.'
      mergedPitchMap = { ...pitchClassWeightMap }
      mergedPositionMap = {}
    }

    const phrases = accumulatedPhrasesRef.current
    accumulatedPhrasesRef.current = []
    prevPhraseEndMsRef.current = null
    const hasPhrases = phrases.length > 0
    const phrasesJson = hasPhrases ? JSON.stringify(phrases) : null
    const summaryStatus: JamSummaryStatus = hasPhrases ? 'pending' : 'skipped'
    const snapshotId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`
    const practiceTrack = resolveJamPracticeTrack({
      trackId: trackIdForSave,
      trackKey: jamDisplayKey,
      trackBpm: jamDisplayBpm,
    })

    try {
      await insertJamSnapshotRow({
        id: snapshotId,
        date: new Date().toISOString(),
        duration_seconds: durationSeconds,
        scale_position_map: Object.keys(mergedPitchMap).length > 0 ? mergedPitchMap : pitchClassWeightMap,
        pitch_class_weight_map: Object.keys(mergedPitchMap).length > 0 ? mergedPitchMap : pitchClassWeightMap,
        position_weight_map: mergedPositionMap,
        inferred_scale_label: inferred === '—' ? null : inferred,
        inferred_mode: inferredMode,
        inference_confidence: inferenceConfidence,
        track_id: trackIdForSave,
        track_label: trackLabelForSave,
        track_key: jamDisplayKey,
        track_bpm: jamDisplayBpm,
        backing_source: aiBackingMetaRef.current?.source ?? (backingMode === 'ai' ? 'ai' : 'classic'),
        backing_key: aiBackingMetaRef.current?.key ?? jamDisplayKey,
        backing_bpm: aiBackingMetaRef.current?.bpm ?? jamDisplayBpm,
        backing_progression: aiBackingMetaRef.current?.progression ?? [],
        backing_prompt: aiBackingMetaRef.current?.prompt ?? lastAiPromptRef.current,
        backing_provider: aiBackingMetaRef.current?.provider ?? null,
        backing_duration_ms: aiBackingMetaRef.current?.durationMs ?? null,
        reliability_tags: reliabilityTags,
        reliability_confidence: reliabilityConfidence,
        reliability_signal_quality: reliabilitySignalQuality,
        recurring_gestures: [],
        coach_summary: coachSummary,
        summary_bundle_json: null,
        phrases_json: phrasesJson,
        summary_status: summaryStatus,
      })
      emit({
        type: 'jam_complete',
        payload: {
          duration_sec: durationSeconds,
          track_id: trackIdForSave,
          track_label: trackLabelForSave,
          inferred_scale_label: inferred === '—' ? null : inferred,
        },
      })
      void useDnaStore.getState().refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save jam snapshot')
      setIsJamming(false)
      setScaleLabel('—')
      setScalePitchClasses(null)
      setScaleRootPitchClass(null)
      setBusy(false)
      return
    }

    setIsJamming(false)
    setScaleLabel('—')
    setScalePitchClasses(null)
    setScaleRootPitchClass(null)
    setTopScales([])
    setLastJamDiagnostics({
      inferredScale: inferred === '—' ? null : inferred,
      confidence: reliabilityConfidence,
      tags: reliabilityTags,
      summaryBundle: null,
    })
    setSummaryModal({
      status: summaryStatus,
      bundle: null,
      coachSummary,
      phrases,
      track: practiceTrack,
    })
    setBusy(false)
    toast.success('Jam saved.')
    lastAiPromptRef.current = null

    if (hasPhrases) {
      const runId = ++summaryRunIdRef.current
      const request = requestJamSummary({
        duration_seconds: durationSeconds,
        pitch_class_weight_map: mergedPitchMap,
        inferred_scale_label: inferred === '—' ? null : inferred,
        inference_confidence: inferenceConfidence,
        track_id: trackIdForSave,
        track_label: trackLabelForSave,
        track_key: jamDisplayKey,
        track_bpm: jamDisplayBpm,
        phrases,
        personaChoice,
        weak_areas: weakAreas,
      })
      void runJamSummary(snapshotId, request, coachSummary)
        .then((bundle) => {
          if (runId !== summaryRunIdRef.current) return
          setSummaryModal((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'ready',
                  bundle,
                  coachSummary: bundle.coach_summary || prev.coachSummary,
                }
              : prev,
          )
          setLastJamDiagnostics((prev) => (prev ? { ...prev, summaryBundle: bundle } : prev))
        })
        .catch(() => {
          if (runId !== summaryRunIdRef.current) return
          setSummaryModal((prev) => (prev ? { ...prev, status: 'failed' } : prev))
        })
    }
  }, [
    backingMode,
    busy,
    classicTrackDef.id,
    classicTrackDef.label,
    isJamming,
    jamDisplayBpm,
    jamDisplayKey,
    personaChoice,
    stopPitch,
    weakAreas,
  ])

  const retryMic = useCallback(() => {
    setWebMicBlocked(false)
    setMicBannerKey((k) => k + 1)
    void attemptStartJam()
  }, [attemptStartJam])

  const copyShareLink = useCallback(() => {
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
      scalePitchClasses: scalePitchClasses ? [...scalePitchClasses] : null,
      rootPitchClass: scaleRootPitchClass,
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
    void writer(url).then(
      () => toast.success('Jam share link copied.'),
      () => toast.error('Clipboard access blocked.'),
    )
  }, [overlayMode, scalePitchClasses, scaleRootPitchClass, selectedNote])

  const changePersona = useCallback((choice: JamPersonaChoice) => {
    setPersonaChoice(choice)
    void saveJamPersonaChoice(choice).catch((e) => {
      log.warn('could not save summary persona', e)
      toast.error('Could not save the summary style on this device.')
    })
  }, [])

  const practicePhrase = useCallback(
    (phraseIndex: number, startMs: number | null | undefined, endMs: number | null | undefined) => {
      const track = summaryModal?.track
      if (!track || startMs == null || endMs == null || endMs <= startMs) {
        toast.error('This phrase has no matching backing loop.')
        return
      }
      setSummaryModal(null)
      router.push(
        buildJamPracticeHref({
          trackId: track.id,
          startMs,
          endMs,
          phraseIndex,
        }),
      )
    },
    [router, summaryModal?.track],
  )

  const toggleFretboardTuner = useCallback(() => {
    void toggleTuner().catch((e) => {
      const message = e instanceof Error ? e.message : String(e)
      toast.error(message === 'MIC_PERMISSION_DENIED' ? 'Microphone permission is required for tuning.' : message)
    })
  }, [toggleTuner])

  const completePlanSlot = useCallback(() => {
    void completePracticePlanSlot({
      router,
      deps: {
        saveLesson: useLessonStore.getState().saveLesson,
        setLessonSectionIndex: useLessonStore.getState().setLessonSectionIndex,
      },
      slotIndex: currentSlotIndex,
      performance: null,
    }).catch((e: unknown) => {
      toast.error(e instanceof Error ? e.message : 'Could not continue the practice plan.')
    })
  }, [currentSlotIndex, router])

  return {
    router,
    jamParams,
    // setup
    backingMode, setBackingMode,
    aiBackingSource, aiBackingPending,
    aiKeyRoot, setAiKeyRoot, aiKeyMode, setAiKeyMode,
    aiBpm, setAiBpm, aiStyle, setAiStyle, aiDurationSec, setAiDurationSec,
    progressionText, setProgressionText, aiProgression,
    lessonBed, setLessonBed,
    classicTrackId, setClassicTrackId, classicTrackDef,
    weakAreas,
    personaChoice, changePersona,
    // derived
    jamDisplayKey, jamDisplayBpm, activeJamTrackSource,
    currentPlan, currentSlotIndex, activePlanJamSlot, finalPlanStep,
    // session
    isJamming, busy, jamTabReady, jamTabExternalAudioSrc, webMicBlocked, micBannerKey,
    summaryModal, setSummaryModal, lastJamDiagnostics, phraseCoachLines,
    // scale
    scaleLabel, scalePitchClasses, scaleRootPitchClass, topScales, lastScaleTintRef,
    // ui
    overlayMode, setOverlayMode, selectedNote, setSelectedNote, fretPulseKey, setFretPulseKey,
    jamStemTabRef,
    // tuner
    tunerState, startCalibration, toggleFretboardTuner,
    // actions
    attemptStartJam, stopAndSave, retryMic, copyShareLink, practicePhrase, completePlanSlot,
    handleJamPlaybackStatus, onJamTabReady, onJamTabError,
    setWebMicBlocked, setMicBannerKey,
  }
}

export type JamSession = ReturnType<typeof useJamSession>
