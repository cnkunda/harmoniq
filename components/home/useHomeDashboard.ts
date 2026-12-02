import { useFocusEffect, useRouter, type Href } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { toast } from '@/components/ToastConfig'
import {
  buildPlayerProfileFromSkillNodes,
  generatePracticePlan,
  loadLearningContextFromPrefs,
  parseTasteProfileJson,
} from '@/src/api/analyze'
import { sessionEntryHrefWithMoodCheck } from '@/src/constants/sessionFlow'
import {
  getAllSkillNodes,
  getActivePracticePlanRow,
  getAppPref,
  getHomeSuggestion,
  getLessonByJobId,
  getLickById,
  listLessonsJournal,
  listSessionsJournal,
} from '@/src/db/client'
import { PREF_MOOD_CHECK_LAST_MOOD, PREF_SPOTIFY_TASTE_PROFILE_JSON, PREF_TASTE_PROFILE_JSON } from '@/src/db/schema'
import type { HomeSuggestion, LessonListRow, SessionJournalRow } from '@/src/db/types'
import { startDemoSession } from '@/src/demo/startDemoSession'
import {
  dismissDailyLick,
  getDailyLick,
  isDailyLickDismissed,
  persistDailyLick,
  type DailyLick,
} from '@/src/home/dailyLick'
import {
  buildRecentItems,
  buildSongFocusHint,
  buildSongPickerRows,
  computeValidPlanSlotIndex,
  resolveRecommendedMinutes,
  shouldShowPracticeModeTabs,
} from '@/src/home/homeDerivations'
import { pickWeakAreaPulseNode } from '@/src/home/weakAreaPulseLogic'
import {
  abandonActivePlan,
  resumeActivePracticePlan,
  startActivePracticePlan,
} from '@/src/session/activePlanPersistence'
import { normalizePracticePlan } from '@/src/session/planNormalization'
import {
  resumePracticePlanFromHome,
  startPracticePlanFromHome,
} from '@/src/session/practicePlanNavigation'
import { runSpotifyConnect } from '@/src/spotify/connectSpotify'
import { useLessonStore } from '@/src/stores/lessonStore'
import { usePlanStore } from '@/src/stores/planStore'
import { useSessionPrefsStore } from '@/src/stores/sessionPrefsStore'
import { useSkillStore } from '@/src/stores/skillStore'
import { spotifyTasteLooksPresent } from '@/src/taste/tasteQuizGate'
import type { PracticePlanPayload } from '@/src/types'
import { lessonFromSavedLick } from '@/src/utils/lessonFromSavedLick'
import { createLogger } from '@/src/utils/logger'

const log = createLogger('[home]')
const dailyLickLog = createLogger('[DailyLick]')

export function useHomeDashboard() {
  const router = useRouter()
  const saveLesson = useLessonStore((s) => s.saveLesson)
  const setLessonSectionIndex = useLessonStore((s) => s.setLessonSectionIndex)
  const [suggestion, setSuggestion] = useState<HomeSuggestion | null>(null)
  const [sessionsLog, setSessionsLog] = useState<SessionJournalRow[]>([])
  const [lessons, setLessons] = useState<LessonListRow[]>([])
  const [loadError, setLoadError] = useState(false)
  const [drillLatestError, setDrillLatestError] = useState<string | null>(null)
  const [dailyLick, setDailyLick] = useState<DailyLick | null>(null)
  const [dailyLickDismissed, setDailyLickDismissed] = useState(false)
  const [lickDateOffset, setLickDateOffset] = useState(0)
  const [practicePlan, setPracticePlan] = useState<PracticePlanPayload | null>(null)
  const [practicePlanMode, setPracticePlanMode] = useState<'preview' | 'resume'>('preview')
  const [practicePlanLoading, setPracticePlanLoading] = useState(false)
  const [practicePlanStartError, setPracticePlanStartError] = useState<string | null>(null)
  const [planStartBusy, setPlanStartBusy] = useState(false)
  const [regenerateBusy, setRegenerateBusy] = useState(false)
  const [demoBusy, setDemoBusy] = useState(false)
  const [spotifyBusy, setSpotifyBusy] = useState(false)
  const [, setTasteSongHints] = useState<string[]>([])
  const [spotifyLinked, setSpotifyLinked] = useState(false)
  const [selectedSongJobId, setSelectedSongJobId] = useState<string | null>(null)
  const [songStartBusy, setSongStartBusy] = useState(false)
  const [songStartError, setSongStartError] = useState<string | null>(null)

  const skillNodes = useSkillStore((s) => s.nodes)
  const loadSkills = useSkillStore((s) => s.loadFromDb)
  const weakPulseNode = useMemo(() => pickWeakAreaPulseNode(skillNodes), [skillNodes])

  const currentPlan = usePlanStore((s) => s.currentPlan)
  const planSlotIndex = usePlanStore((s) => s.currentSlotIndex)
  const homePracticeMode = useSessionPrefsStore((s) => s.homePracticeMode)
  const setHomePracticeMode = useSessionPrefsStore((s) => s.setHomePracticeMode)

  const validPlanSlotIndex = useMemo(
    () => computeValidPlanSlotIndex({ practicePlan, currentPlan, planSlotIndex }),
    [practicePlan, currentPlan, planSlotIndex],
  )

  const songPickerSongs = useMemo(
    () => buildSongPickerRows({ lessons, sessions: sessionsLog, suggestion }),
    [lessons, sessionsLog, suggestion],
  )
  const defaultSongJobId = songPickerSongs[0]?.jobId ?? null
  const selectedSong =
    songPickerSongs.find((song) => song.jobId === selectedSongJobId) ??
    songPickerSongs.find((song) => song.jobId === defaultSongJobId) ??
    null
  const songFocusHint = useMemo(() => buildSongFocusHint(suggestion), [suggestion])

  const openLessonRow = useCallback(
    async (jobId: string, title: string | null): Promise<string | null> => {
      try {
        const fullLesson = await getLessonByJobId(jobId)
        if (!fullLesson) {
          return `${title?.trim() || 'Song'} not found. Try opening from Library.`
        }
        saveLesson(fullLesson)
        setLessonSectionIndex(0)
        const skipTune = useSessionPrefsStore.getState().skipTuneStep
        const href = await sessionEntryHrefWithMoodCheck(skipTune)
        router.replace(href)
        return null
      } catch (error) {
        log.warn('could not open song', error)
        return 'Could not open song.'
      }
    },
    [router, saveLesson, setLessonSectionIndex],
  )

  const onStartSelectedSong = useCallback(() => {
    if (!selectedSong || songStartBusy) return
    setSongStartError(null)
    setSongStartBusy(true)
    void openLessonRow(selectedSong.jobId, selectedSong.title)
      .then((error) => {
        if (error) {
          setSongStartError(error)
          toast.error(error)
        }
      })
      .finally(() => setSongStartBusy(false))
  }, [openLessonRow, selectedSong, songStartBusy])

  const refresh = useCallback((options?: { keepPreviewOnError?: boolean }) => {
    setLoadError(false)
    setDrillLatestError(null)
    setPracticePlanStartError(null)
    setPracticePlanLoading(true)
    return Promise.all([
      getHomeSuggestion(),
      listSessionsJournal(),
      listLessonsJournal(),
      getAllSkillNodes(),
      getAppPref(PREF_TASTE_PROFILE_JSON),
      getAppPref(PREF_SPOTIFY_TASTE_PROFILE_JSON),
      getActivePracticePlanRow(),
    ])
      .then(async ([homeSuggestion, sessions, lessons, skillRows, tasteRaw, spotifyRaw, activePlanRow]) => {
        setSuggestion(homeSuggestion)
        setSessionsLog(sessions)
        setLessons(lessons)
        setLoadError(false)
        setSpotifyLinked(spotifyTasteLooksPresent(spotifyRaw))

        await useSkillStore.getState().loadFromDb()

        // B7: daily lick — deterministic Slonimsky pattern
        try {
          const lickDate = new Date()
          lickDate.setDate(lickDate.getDate() + lickDateOffset)
          const lick = getDailyLick(lickDate)
          const dismissed = await isDailyLickDismissed(lickDate)
          setDailyLick(lick)
          setDailyLickDismissed(dismissed)
          if (!dismissed) {
            void persistDailyLick(lickDate)
          }
        } catch {
          setDailyLick(null)
          setDailyLickDismissed(true)
        }

        if (activePlanRow && homePracticeMode === 'plan') {
          const inMemory = usePlanStore.getState().currentPlan
          const activePlan =
            inMemory?.plan_id === activePlanRow.plan_id
              ? inMemory
              : await resumeActivePracticePlan()
          if (activePlan?.slots.length) {
            setPracticePlan(activePlan)
            setPracticePlanMode('resume')
            setPracticePlanLoading(false)
            return
          }
        }

        setPracticePlanMode('preview')

        if (homeSuggestion?.kind === 'cold_start' && lessons.length === 0) {
          setPracticePlan(null)
          setPracticePlanLoading(false)
          return
        }

        // Commit 164: single-song mode skips plan generation; active plans still resume above.
        if (homePracticeMode === 'single') {
          setPracticePlan(null)
          setPracticePlanLoading(false)
          return
        }

        const planState = usePlanStore.getState()
        const cachedPreview = planState.homePreviewPlan
        const hasMultiLessonLibrary = lessons.length >= 2
        const cachedIsFullSequencerPlan = (cachedPreview?.slots?.length ?? 0) === 4
        if (
          cachedPreview?.slots?.length &&
          !planState.isHomePreviewStale() &&
          (!hasMultiLessonLibrary || cachedIsFullSequencerPlan)
        ) {
          const normalizedPreview = normalizePracticePlan(cachedPreview)
          setPracticePlan(normalizedPreview)
          setPracticePlanLoading(false)
          return
        }

        try {
          const taste = parseTasteProfileJson(tasteRaw)
          const learningCtx = await loadLearningContextFromPrefs()
          const profile = buildPlayerProfileFromSkillNodes(skillRows, taste, learningCtx)
          const moodRaw = ((await getAppPref(PREF_MOOD_CHECK_LAST_MOOD)) ?? '').trim()
          const mood =
            moodRaw === 'focused' || moodRaw === 'loose' || moodRaw === 'tired' || moodRaw === 'on_fire'
              ? moodRaw
              : undefined
          const libraryLessons = (
            await Promise.all(lessons.map((l) => getLessonByJobId(l.job_id)))
          ).filter((row): row is NonNullable<typeof row> => row != null)
          const plan = await generatePracticePlan({
            player_profile: profile,
            job_ids: lessons.map((l) => l.job_id),
            duration_minutes: 25,
            mood,
            library_lessons: libraryLessons,
          })
          const next = plan.slots?.length ? normalizePracticePlan(plan) : null
          setPracticePlan(next)
          if (next) {
            usePlanStore.getState().setHomePreviewPlan(next)
          }
        } catch (e) {
          log.warn('practice plan unavailable', e)
          if (options?.keepPreviewOnError) {
            setPracticePlanStartError('Could not regenerate your plan. Try again.')
          } else {
            setPracticePlan(null)
          }
        } finally {
          setPracticePlanLoading(false)
        }
      })
      .catch((e) => {
        log.error('refresh failed', e)
        setLoadError(true)
        setSessionsLog([])
        setPracticePlanLoading(false)
        setSpotifyLinked(false)
        if (options?.keepPreviewOnError) {
          setPracticePlanStartError('Could not regenerate your plan. Try again.')
        } else {
          setPracticePlan(null)
        }
      })
  }, [lickDateOffset, homePracticeMode])

  useFocusEffect(
    useCallback(() => {
      refresh()
    }, [refresh]),
  )

  const goAnalyze = () => router.push('/add-song')
  const goSession = () => {
    void sessionEntryHrefWithMoodCheck(useSessionPrefsStore.getState().skipTuneStep).then((href) =>
      router.push(href as Href),
    )
  }
  const goLibrary = () => router.push('/library')
  const goListening = () => router.push('/(tabs)/discover')

  const onStartDemoLesson = useCallback(() => {
    if (demoBusy) return
    setDemoBusy(true)
    void startDemoSession(router, saveLesson, setLessonSectionIndex)
      .then(() => refresh())
      .catch((e) => log.warn('demo session', e))
      .finally(() => setDemoBusy(false))
  }, [demoBusy, refresh, router, saveLesson, setLessonSectionIndex])

  const onConnectSpotify = useCallback(() => {
    if (spotifyBusy) return
    setSpotifyBusy(true)
    void runSpotifyConnect({
      onProfile: () =>
        void loadSkills().then(() => {
          void refresh()
        }),
    }).finally(() => setSpotifyBusy(false))
  }, [spotifyBusy, refresh, loadSkills])

  useEffect(() => {
    if (suggestion?.kind !== 'cold_start') {
      setTasteSongHints([])
      return
    }
    void getAppPref(PREF_TASTE_PROFILE_JSON).then((raw) => {
      const t = parseTasteProfileJson(raw)
      const list = t?.song_candidates?.filter((s) => typeof s === 'string' && s.trim()) ?? []
      setTasteSongHints(list.slice(0, 8))
    })
  }, [suggestion])

  const recentItems = useMemo(() => buildRecentItems(lessons), [lessons])

  const startDailyLick = useCallback(async () => {
    if (!dailyLick) return
    try {
      const plan: PracticePlanPayload = {
        plan_id: `${dailyLick.id}-plan`,
        slots: [
          {
            slot_id: `${dailyLick.id}-slot`,
            slot_type: 'warmup',
            difficulty: 1,
            intent: 'practice',
            target_skill: dailyLick.pattern.techniqueTags[0] ?? null,
            duration_seconds: dailyLick.pattern.defaultDurationSeconds,
            title: dailyLick.name,
            coach_intro: dailyLick.description,
            warmup_plan: {
              exercises: [
                {
                  name: dailyLick.name,
                  description: dailyLick.description,
                  duration_seconds: dailyLick.pattern.defaultDurationSeconds,
                  technique_tag: dailyLick.pattern.techniqueTags[0] ?? 'finger_independence',
                  bpm: 80,
                  fretboard_guide: {
                    cells: dailyLick.pattern.fretboardCells,
                    caption: dailyLick.pattern.caption ?? null,
                  },
                },
              ],
              total_duration_seconds: dailyLick.pattern.defaultDurationSeconds,
            },
          },
        ],
        total_duration_seconds: dailyLick.pattern.defaultDurationSeconds,
      }
      await startActivePracticePlan(plan)
      router.push('/session/warmup')
    } catch {
      toast.error('Could not start daily lick.')
    }
  }, [dailyLick, router])

  const onDismissDailyLick = useCallback(async () => {
    try {
      await dismissDailyLick()
      setDailyLickDismissed(true)
    } catch {
      dailyLickLog.debug('dismiss failed')
    }
  }, [])

  const drillLatestSavedLick = useCallback(async () => {
    if (suggestion?.kind !== 'library_saved') return
    setDrillLatestError(null)
    try {
      const row = await getLickById(suggestion.latest.id)
      if (!row) {
        setDrillLatestError('That save is no longer in your library. Open Library from the tab bar.')
        return
      }
      saveLesson(lessonFromSavedLick(row, 0))
      setLessonSectionIndex(0)
      router.push('/session/study')
    } catch {
      setDrillLatestError('Could not open your latest save.')
    }
  }, [router, saveLesson, setLessonSectionIndex, suggestion])

  const recommendedMinutes = useMemo(() => resolveRecommendedMinutes(practicePlan), [practicePlan])

  const onStartPracticePlan = useCallback(() => {
    if (!practicePlan?.slots?.length || planStartBusy) return
    setPracticePlanStartError(null)
    setPlanStartBusy(true)
    const deps = { saveLesson, setLessonSectionIndex }
    const action =
      practicePlanMode === 'resume'
        ? resumePracticePlanFromHome(router, deps)
        : startPracticePlanFromHome(router, deps, practicePlan)
    void action
      .catch((e) => {
        const msg = e instanceof Error ? e.message : 'Could not start this plan.'
        setPracticePlanStartError(msg)
      })
      .finally(() => setPlanStartBusy(false))
  }, [practicePlan, planStartBusy, practicePlanMode, router, saveLesson, setLessonSectionIndex])

  const onRegeneratePracticePlan = useCallback(() => {
    if (regenerateBusy || practicePlanMode === 'resume') return
    setPracticePlanStartError(null)
    usePlanStore.getState().setHomePreviewPlan(null)
    setRegenerateBusy(true)
    void refresh({ keepPreviewOnError: true }).finally(() => setRegenerateBusy(false))
  }, [regenerateBusy, practicePlanMode, refresh])

  const onResetPracticePlan = useCallback(async () => {
    const planId = usePlanStore.getState().currentPlan?.plan_id ?? practicePlan?.plan_id
    if (!planId) return
    setPracticePlanStartError(null)
    try {
      await abandonActivePlan(planId)
      usePlanStore.getState().setHomePreviewPlan(null)
      setPracticePlan(null)
      setPracticePlanMode('preview')
      await refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not reset this session.')
      throw e
    }
  }, [practicePlan?.plan_id, refresh])

  const displayedPlanSlotIndex =
    practicePlanMode === 'resume'
      ? Math.min(planSlotIndex, Math.max(0, (practicePlan?.slots.length ?? 1) - 1))
      : validPlanSlotIndex

  const showPracticeModeTabs = shouldShowPracticeModeTabs(suggestion, lessons.length)

  return {
    router,
    // data
    suggestion, sessionsLog, lessons, loadError, drillLatestError,
    dailyLick, dailyLickDismissed, practicePlan, practicePlanMode, practicePlanLoading,
    practicePlanStartError, planStartBusy, regenerateBusy, demoBusy, spotifyBusy, spotifyLinked,
    selectedSongJobId, setSelectedSongJobId, songStartBusy, songStartError,
    homePracticeMode, setHomePracticeMode,
    // derived
    weakPulseNode, validPlanSlotIndex, songPickerSongs, selectedSong, songFocusHint,
    recentItems, recommendedMinutes, displayedPlanSlotIndex, showPracticeModeTabs,
    // actions
    refresh, openLessonRow, onStartSelectedSong, onStartDemoLesson, onConnectSpotify,
    startDailyLick, onDismissDailyLick, drillLatestSavedLick,
    onStartPracticePlan, onRegeneratePracticePlan, onResetPracticePlan,
    goAnalyze, goSession, goLibrary, goListening,
    // lick navigation
    setLickDateOffset,
  }
}

export type HomeDashboard = ReturnType<typeof useHomeDashboard>
