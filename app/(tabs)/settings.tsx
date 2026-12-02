import { useFocusEffect } from 'expo-router'
import * as FileSystem from 'expo-file-system/legacy'
import { useRouter } from 'expo-router'
import * as Sharing from 'expo-sharing'
import {
  BarChart3,
  ChevronRight,
  Database,
  Download,
  Eye,
  Guitar,
  Link2,
  MessageSquare,
  Music,
  Settings as SettingsIcon,
  ShieldCheck,
  Sliders,
  Trash2,
  User,
} from 'lucide-react-native'
import { useCallback, useEffect, useState } from 'react'
import {
  Alert,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { AnimatedPressable } from '@/components/AnimatedPressable'
import { Button } from '@/components/Button'
import { FormCheckbox } from '@/components/FormCheckbox'
import {
  SettingsCard,
  SettingsChips,
  SettingsSection,
  SettingsSegmented,
  SettingsSlider,
  SettingsSwitch,
} from '@/components/settings'
import { toast } from '@/components/ToastConfig'
import { analyticsEventsToCsv } from '@/src/analytics/csv'
import {
  clearAnalyticsQueue,
  emit,
  flushAnalytics,
  setAnalyticsEnabled as setAnalyticsBusEnabled,
} from '@/src/analytics/eventBus'
import { disconnectSpotifyServer, fetchSpotifyTasteProfile, parseTasteProfileJson } from '@/src/api/analyze'
import { hydrateVoiceCoachPrefs } from '@/src/audio/hydrateVoiceCoachPrefs'
import { stop as stopVoiceCoach } from '@/src/audio/voiceCoach'
import { colors } from '@/src/constants/colors'
import {
  buildJournalExportText,
  clearAllPracticeData,
  getAppPref,
  getSessionCount,
  getUserFeedbackStats,
  initDb,
  listAnalyticsEvents,
  setAppPref,
} from '@/src/db/client'
import {
  COACH_VOICE_OPTIONS,
  PREF_ANALYTICS_OPT_OUT,
  PREF_COACH_VOICE,
  PREF_EXPERIENCE_LEVEL,
  PREF_METRONOME_DEFAULT_ON,
  PREF_MOOD_CHECK_SKIP,
  PREF_PREFER_FULL_TABS,
  PREF_PREFER_SIMPLER_TABS_LEGACY,
  PREF_SESSION_INCLUDE_LISTEN,
  PREF_SPOTIFY_CLIENT_SESSION,
  PREF_SPOTIFY_TASTE_PROFILE_JSON,
  PREF_STANDARD_TUNING_HZ,
  PREF_STYLE_FOCUS,
  PREF_TASTE_PROFILE_JSON,
  PREF_VOICE_COACH_ENABLED,
  PREF_VOICE_COACH_GENDER,
  PREF_VOICE_COACH_RATE,
  type CoachVoiceId,
} from '@/src/db/schema'
import type { UserFeedbackStats } from '@/src/db/types'
import { useTabContentInset } from '@/src/layout/useTabContentInset'
import { GUITAR_HANDS, parseGuitarHand } from '@/src/preferences/guitarHand'
import { OUTPUT_TIERS, parseOutputTier } from '@/src/preferences/outputTier'
import { runSpotifyConnect } from '@/src/spotify/connectSpotify'
import { fetchPersistAndDeriveSpotifyTaste } from '@/src/spotify/fetchPersistAndDeriveSpotify'
import { formatSpotifySetupError } from '@/src/spotify/spotifyConnectErrors'
import { useAnalysisJobsStore } from '@/src/stores/analysisJobsStore'
import { useGuitarHandStore } from '@/src/stores/guitarHandStore'
import { useLessonStore } from '@/src/stores/lessonStore'
import { useOutputTierStore } from '@/src/stores/outputTierStore'
import { useSessionAnnotationsStore } from '@/src/stores/sessionAnnotationsStore'
import { useSessionPrefsStore } from '@/src/stores/sessionPrefsStore'
import { useSkillStore } from '@/src/stores/skillStore'
import type { VoiceGenderPref } from '@/src/stores/voiceCoachPrefsStore'
import { useVoiceCoachPrefsStore } from '@/src/stores/voiceCoachPrefsStore'
import type { SpotifyTasteProfile } from '@/src/types'
import { shareExportedBlob } from '@/src/utils/exportShare'
import { createLogger } from '@/src/utils/logger'

const log = createLogger('[settings]')

function isCoachVoice(s: string): s is CoachVoiceId {
  return (COACH_VOICE_OPTIONS as readonly string[]).includes(s)
}

function parseStoredSpotifyProfile(raw: string | null): SpotifyTasteProfile | null {
  if (!raw || !raw.trim()) return null
  try {
    const o = JSON.parse(raw) as unknown
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null
    const rec = o as Record<string, unknown>
    const top_genres = Array.isArray(rec.top_genres) ? rec.top_genres.filter((x) => typeof x === 'string') : []
    const top_artists = Array.isArray(rec.top_artists) ? rec.top_artists.filter((x) => typeof x === 'string') : []
    const energy_avg = typeof rec.energy_avg === 'number' && Number.isFinite(rec.energy_avg) ? rec.energy_avg : 0
    const tempo_avg = typeof rec.tempo_avg === 'number' && Number.isFinite(rec.tempo_avg) ? rec.tempo_avg : 0
    const instrumentalness_avg =
      typeof rec.instrumentalness_avg === 'number' && Number.isFinite(rec.instrumentalness_avg)
        ? rec.instrumentalness_avg
        : 0
    return { top_genres, top_artists, energy_avg, tempo_avg, instrumentalness_avg }
  } catch {
    return null
  }
}

export default function SettingsScreen() {
  const router = useRouter()
  const tabInset = useTabContentInset()
  const skipTuneStep = useSessionPrefsStore((s) => s.skipTuneStep)
  const setSkipTuneStep = useSessionPrefsStore((s) => s.setSkipTuneStep)
  const loadSkills = useSkillStore((s) => s.loadFromDb)
  const resetLesson = useLessonStore((s) => s.resetLesson)
  const clearAnnotations = useSessionAnnotationsStore((s) => s.clearAll)
  const outputTier = useOutputTierStore((s) => s.tier)
  const setOutputTier = useOutputTierStore((s) => s.setTier)
  const guitarHand = useGuitarHandStore((s) => s.hand)
  const setGuitarHand = useGuitarHandStore((s) => s.setHand)
  const user = useSkillStore((s) => s.nodes)
  const [sessionsCount, setSessionsCount] = useState(0)

  const [preferFullTabs, setPreferFullTabs] = useState(false)
  const [tuningHz, setTuningHz] = useState('440')
  const [styleFocus, setStyleFocus] = useState('')
  const [metronomeDefaultOn, setMetronomeDefaultOn] = useState(true)
  const [skipMoodCheck, setSkipMoodCheck] = useState(false)
  const [includeListen, setIncludeListen] = useState(false)
  const includeListenStep = includeListen
  const setIncludeListenStep = setIncludeListen
  const [coachVoice, setCoachVoice] = useState<CoachVoiceId>('warm')
  const [voiceCoachEnabled, setVoiceCoachEnabled] = useState(true)
  const [voiceCoachRate, setVoiceCoachRate] = useState(1)
  const [voiceCoachGender, setVoiceCoachGender] = useState<VoiceGenderPref>('default')
  const [exportBusy, setExportBusy] = useState(false)
  const [spotifyProfile, setSpotifyProfile] = useState<SpotifyTasteProfile | null>(null)
  const [derivedTasteLabel, setDerivedTasteLabel] = useState<string | null>(null)
  const [experienceLevelSaved, setExperienceLevelSaved] = useState<string | null>(null)
  const [feedbackStats, setFeedbackStats] = useState<UserFeedbackStats | null>(null)
  const [analyticsEnabled, setAnalyticsEnabled] = useState(true)
  const [analyticsEventCount, setAnalyticsEventCount] = useState(0)
  const [analyticsExportBusy, setAnalyticsExportBusy] = useState(false)

  const loadPrefs = useCallback(async () => {
    await initDb()
    await loadSkills()
    setSessionsCount(await getSessionCount())
    const [full, legacyFull, hz, style, metro, skipMood, voice, tasteJson, derivedTasteRaw, expSaved, analyticsOptOut] =
      await Promise.all([
        getAppPref(PREF_PREFER_FULL_TABS),
        getAppPref(PREF_PREFER_SIMPLER_TABS_LEGACY),
        getAppPref(PREF_STANDARD_TUNING_HZ),
        getAppPref(PREF_STYLE_FOCUS),
        getAppPref(PREF_METRONOME_DEFAULT_ON),
        getAppPref(PREF_MOOD_CHECK_SKIP),
        getAppPref(PREF_COACH_VOICE),
        getAppPref(PREF_SPOTIFY_TASTE_PROFILE_JSON),
        getAppPref(PREF_TASTE_PROFILE_JSON),
        getAppPref(PREF_EXPERIENCE_LEVEL),
        getAppPref(PREF_ANALYTICS_OPT_OUT),
      ])
    setPreferFullTabs(full === '1' || (full == null && legacyFull === '0'))
    setTuningHz(hz && hz.trim() ? hz : '440')
    setStyleFocus(style ?? '')
    setMetronomeDefaultOn(metro !== '0')
    setSkipMoodCheck(skipMood === '1')
    const includeRaw = await getAppPref(PREF_SESSION_INCLUDE_LISTEN)
    setIncludeListen(includeRaw === '1')
    setAnalyticsEnabled(analyticsOptOut !== '1')
    const vRaw = voice ?? ''
    setCoachVoice(isCoachVoice(vRaw) ? vRaw : 'warm')
    setSpotifyProfile(parseStoredSpotifyProfile(tasteJson))
    const dt = parseTasteProfileJson(derivedTasteRaw)
    setDerivedTasteLabel(dt?.style_label?.trim() ? dt.style_label.trim() : null)
    const ex = expSaved?.trim().toLowerCase()
    setExperienceLevelSaved(ex === 'beginner' || ex === 'intermediate' || ex === 'advanced' ? ex : null)
    await hydrateVoiceCoachPrefs()
    const vc = useVoiceCoachPrefsStore.getState()
    setVoiceCoachEnabled(vc.enabled)
    setVoiceCoachRate(vc.rate)
    setVoiceCoachGender(vc.gender)
  }, [loadSkills])

  useFocusEffect(
    useCallback(() => {
      void loadPrefs()
    }, [loadPrefs]),
  )

  useFocusEffect(
    useCallback(() => {
      void getUserFeedbackStats()
        .then(setFeedbackStats)
        .catch((e) => {
          toast.error(`Could not load feedback stats: ${e instanceof Error ? e.message : 'unknown error'}`)
        })
    }, []),
  )

  useFocusEffect(
    useCallback(() => {
      let cancelled = false
      void (async () => {
        await flushAnalytics().catch((e) => {
          log.warn('analytics flush skipped', e instanceof Error ? e.message : String(e))
        })
        try {
          const events = await listAnalyticsEvents()
          if (!cancelled) setAnalyticsEventCount(events.length)
        } catch (e) {
          if (!cancelled) {
            toast.error(`Could not load analytics events: ${e instanceof Error ? e.message : 'unknown error'}`)
          }
        }
      })()
      return () => {
        cancelled = true
      }
    }, []),
  )

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'web' || typeof window === 'undefined') return
      const sp = new URLSearchParams(window.location.search)
      const oauth = sp.get('spotify_oauth')
      const cs = (sp.get('client_session') ?? '').trim()
      if (oauth === '1' && cs) {
        window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`)
        void (async () => {
          try {
            const profile = await fetchPersistAndDeriveSpotifyTaste(cs)
            setSpotifyProfile(profile)
            await loadSkills()
            await loadPrefs()
            toast.success('Spotify connected.')
          } catch (e) {
            toast.error(formatSpotifySetupError(e))
          }
        })()
        return
      }
      if (oauth === '0' || sp.get('spotify_error') === '1') {
        window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`)
        toast.error('Spotify authorization was cancelled or failed.')
      }
    }, [loadPrefs, loadSkills]),
  )

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const cs = (await getAppPref(PREF_SPOTIFY_CLIENT_SESSION))?.trim() ?? ''
      const raw = await getAppPref(PREF_SPOTIFY_TASTE_PROFILE_JSON)
      const local = parseStoredSpotifyProfile(raw)
      if (!cs || !local) return
      try {
        const fresh = await fetchSpotifyTasteProfile(cs)
        if (!cancelled) {
          await setAppPref(PREF_SPOTIFY_TASTE_PROFILE_JSON, JSON.stringify(fresh))
          setSpotifyProfile(fresh)
        }
      } catch {
        // Keep cached taste when Spotify or backend is unavailable (PRIORITIES §67).
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const persistSimpler = async (v: boolean) => {
    setPreferFullTabs(v)
    await setAppPref(PREF_PREFER_FULL_TABS, v ? '1' : '0')
  }

  const persistTuning = async () => {
    const n = Number.parseFloat(tuningHz)
    if (!Number.isFinite(n) || n < 420 || n > 460) {
      toast.error('Tuning A4: use a number between 420 and 460 Hz.')
      return
    }
    await setAppPref(PREF_STANDARD_TUNING_HZ, String(n))
    toast.success('Reference pitch saved.')
  }

  const persistStyle = async () => {
    await setAppPref(PREF_STYLE_FOCUS, styleFocus.trim())
    toast.success('Style focus saved.')
  }

  const persistOutputTier = async (value: string) => {
    const next = parseOutputTier(value)
    if (!next) {
      toast.error(`Unknown notation complexity: ${value}`)
      return
    }
    try {
      await setOutputTier(next)
      toast.success(`Notation set to ${next}.`)
    } catch (e) {
      toast.error(`Could not save notation complexity: ${e instanceof Error ? e.message : 'unknown error'}`)
    }
  }

  const persistGuitarHand = async (value: string) => {
    const next = parseGuitarHand(value)
    if (!next) {
      toast.error(`Unknown playing hand: ${value}`)
      return
    }
    try {
      await setGuitarHand(next)
      toast.success(`Playing hand set to ${next}.`)
    } catch (e) {
      toast.error(`Could not save playing hand: ${e instanceof Error ? e.message : 'unknown error'}`)
    }
  }

  const persistMetronome = async (v: boolean) => {
    setMetronomeDefaultOn(v)
    await setAppPref(PREF_METRONOME_DEFAULT_ON, v ? '1' : '0')
  }

  const persistSkipMoodCheck = async (v: boolean) => {
    setSkipMoodCheck(v)
    await setAppPref(PREF_MOOD_CHECK_SKIP, v ? '1' : '0')
  }

  const persistIncludeListen = async (v: boolean) => {
    setIncludeListen(v)
    await setAppPref(PREF_SESSION_INCLUDE_LISTEN, v ? '1' : '0')
  }

  const persistVoice = async (v: CoachVoiceId) => {
    setCoachVoice(v)
    await setAppPref(PREF_COACH_VOICE, v)
  }

  const persistVoiceCoachEnabled = async (v: boolean) => {
    setVoiceCoachEnabled(v)
    await setAppPref(PREF_VOICE_COACH_ENABLED, v ? '1' : '0')
    useVoiceCoachPrefsStore.getState().setAll({ enabled: v })
    if (!v) stopVoiceCoach()
  }

  const persistVoiceCoachRate = async (v: number) => {
    const clamped = Math.max(0.7, Math.min(1.2, v))
    setVoiceCoachRate(clamped)
    await setAppPref(PREF_VOICE_COACH_RATE, String(clamped))
    useVoiceCoachPrefsStore.getState().setAll({ rate: clamped })
  }

  const persistVoiceCoachGender = async (g: VoiceGenderPref) => {
    setVoiceCoachGender(g)
    await setAppPref(PREF_VOICE_COACH_GENDER, g)
    useVoiceCoachPrefsStore.getState().setAll({ gender: g })
  }

  const persistAnalyticsEnabled = async (nextEnabled: boolean) => {
    try {
      await setAnalyticsBusEnabled(nextEnabled)
      setAnalyticsEnabled(nextEnabled)
      toast.success(nextEnabled ? 'Practice data sharing enabled.' : 'Practice data sharing paused.')
    } catch (e) {
      toast.error(`Could not save analytics preference: ${e instanceof Error ? e.message : 'unknown error'}`)
    }
  }

  const exportAnalyticsCsv = async () => {
    setAnalyticsExportBusy(true)
    try {
      await flushAnalytics().catch((e) => {
        log.warn('analytics flush skipped', e instanceof Error ? e.message : String(e))
      })
      const events = await listAnalyticsEvents()
      setAnalyticsEventCount(events.length)
      if (events.length === 0) {
        toast.error('No analytics events to export yet.')
        return
      }
      const stamp = new Date().toISOString().slice(0, 10)
      const fileName = `harmoniq-analytics-${stamp}.csv`
      const csv = analyticsEventsToCsv(events)
      await shareExportedBlob({
        blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }),
        mimeType: 'text/csv;charset=utf-8',
        contentDisposition: `attachment; filename="${fileName}"`,
        fallbackBase: `harmoniq-analytics-${stamp}`,
        dialogTitle: 'Export practice data',
      })
      emit({
        type: 'feature_usage',
        payload: { feature: 'analytics_export', event_count: events.length },
      })
      toast.success('Practice data export ready.')
    } catch (e) {
      toast.error(`Analytics export failed: ${e instanceof Error ? e.message : 'unknown error'}`)
    } finally {
      setAnalyticsExportBusy(false)
    }
  }

  const exportJournal = async () => {
    setExportBusy(true)
    try {
      const text = await buildJournalExportText()
      const stamp = new Date().toISOString().slice(0, 10)
      const fileName = `harmoniq-journal-${stamp}.txt`
      if (Platform.OS === 'web') {
        if (typeof document === 'undefined' || typeof Blob === 'undefined') {
          toast.error('Export is not available in this environment.')
          return
        }
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = fileName
        a.rel = 'noopener'
        a.click()
        URL.revokeObjectURL(url)
        toast.success('Download started.')
        return
      }
      const dir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory
      if (!dir) throw new Error('No writable directory')
      const path = `${dir}${fileName}`
      await FileSystem.writeAsStringAsync(path, text, { encoding: FileSystem.EncodingType.UTF8 })
      const canShare = await Sharing.isAvailableAsync()
      if (!canShare) {
        toast.success(`Saved to ${path}`)
        return
      }
      await Sharing.shareAsync(path, { mimeType: 'text/plain', dialogTitle: 'Export journal' })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed')
    } finally {
      setExportBusy(false)
    }
  }

  const runClearPracticeData = () => {
    void (async () => {
      try {
        clearAnalyticsQueue()
        await clearAllPracticeData()
        await useAnalysisJobsStore.getState().clearAll()
        clearAnalyticsQueue()
        setAnalyticsEventCount(0)
        resetLesson()
        clearAnnotations()
        await loadSkills()
        toast.success('Local practice data cleared.')
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Clear failed')
      }
    })()
  }

  const connectSpotify = () => {
    void runSpotifyConnect({ onProfile: setSpotifyProfile })
  }

  const disconnectSpotify = () => {
    void (async () => {
      try {
        const cs = (await getAppPref(PREF_SPOTIFY_CLIENT_SESSION))?.trim() ?? ''
        if (cs) {
          try {
            await disconnectSpotifyServer(cs)
          } catch {
            // Still clear local prefs so the UI matches user intent.
          }
        }
        await setAppPref(PREF_SPOTIFY_CLIENT_SESSION, '')
        await setAppPref(PREF_SPOTIFY_TASTE_PROFILE_JSON, '')
        setSpotifyProfile(null)
        toast.success('Spotify disconnected.')
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Disconnect failed')
      }
    })()
  }

  const confirmClear = () => {
    const detail =
      'Sessions, licks, jam history, and skill progress will be removed. Section annotations and the loaded lesson are cleared. Settings on this screen are kept.'
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`Clear all practice data?\n\n${detail}`)) {
        runClearPracticeData()
      }
      return
    }
    Alert.alert('Clear all practice data?', detail, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: runClearPracticeData },
    ])
  }

  return (
    <SafeAreaView className="flex-1 bg-wood-900" edges={['top', 'left', 'right']}>
      <ScrollView className="flex-1 px-6 py-6" contentContainerStyle={{ paddingBottom: tabInset }}>
        {/* Header */}
        <View className="mb-6">
          <Text className="font-serif text-3xl text-cream">Settings</Text>
          <Text className="mt-2 font-sans text-sm text-muted-light">
            Customize your practice experience
          </Text>
        </View>

        {/* User Profile Card */}
        <SettingsCard
          title="Your Profile"
          description="Track your progress and customize your experience"
          icon={User}
          variant="gradient"
        >
          <View className="mt-4 flex-row items-center gap-4">
            <View className="h-16 w-16 items-center justify-center rounded-full bg-wood-800/60 border border-wood-600">
              <User color={colors.amber.accent} size={32} strokeWidth={2} />
            </View>
            <View className="flex-1">
              <Text className="font-serif text-lg text-cream">Guitarist</Text>
              {experienceLevelSaved ? (
                <Text className="mt-1 font-sans text-sm text-amber-light/80 capitalize">
                  {experienceLevelSaved} player
                </Text>
              ) : (
                <Text className="mt-1 font-sans text-sm text-muted-light">
                  Experience level not set
                </Text>
              )}
            </View>
          </View>
          <View className="mt-4 flex-row gap-4">
            <View className="flex-1 rounded-lg bg-wood-900/40 border border-wood-600/50 p-3">
              <Text className="font-sans text-2xl font-serif text-amber-light">{user.length}</Text>
              <Text className="mt-1 font-sans text-xs text-muted-light uppercase tracking-wider">
                Skills
              </Text>
            </View>
            <View className="flex-1 rounded-lg bg-wood-900/40 border border-wood-600/50 p-3">
              <Text className="font-sans text-2xl font-serif text-amber-light">{sessionsCount}</Text>
              <Text className="mt-1 font-sans text-xs text-muted-light uppercase tracking-wider">
                Sessions
              </Text>
            </View>
          </View>
          <AnimatedPressable
            onPress={() => router.push('/settings/feedback')}
            haptic="light"
            className="mt-4 flex-row items-center gap-3 rounded-lg border border-wood-600/50 bg-wood-900/40 p-3"
            accessibilityRole="button"
            accessibilityLabel="Open feedback and corrections"
          >
            <MessageSquare color={colors.amber.accent} size={20} strokeWidth={2} />
            <View className="flex-1">
              <Text className="font-sans-medium text-sm text-cream">Feedback & corrections</Text>
              <Text className="mt-0.5 font-sans text-xs text-muted-light">
                {feedbackStats && feedbackStats.total > 0
                  ? `${feedbackStats.total} report${feedbackStats.total === 1 ? '' : 's'}${
                      feedbackStats.most_corrected_chords[0]
                        ? ` · most corrected ${feedbackStats.most_corrected_chords[0].chord}`
                        : ''
                    }`
                  : 'Review your reported chords and notes'}
              </Text>
            </View>
            <ChevronRight color={colors.muted.light} size={18} strokeWidth={2} />
          </AnimatedPressable>
        </SettingsCard>

        {/* Practice Settings */}
        <SettingsSection
          icon={Guitar}
          title="Practice Settings"
          description="Customize how you learn and practice"
          defaultOpen={true}
        >
          <SettingsSwitch
            label="Always use full tabs"
            description="Keep the full tab even when transcription confidence is low (auto-switches to skeleton by default)"
            value={preferFullTabs}
            onValueChange={(v) => void persistSimpler(v)}
          />
          <View className="mt-4 border-t border-wood-600/35 pt-4">
            <Text className="font-sans-medium text-xs uppercase tracking-wide text-amber-light mb-3">
              Session Start
            </Text>
            <FormCheckbox
              checked={skipTuneStep}
              onCheckedChange={(v) => void setSkipTuneStep(v)}
              label="Skip tuning & room noise before sessions"
              labelClassName="text-cream"
              surface="wood"
            />
            <SettingsSwitch
              label="Include Listen at session start"
              description="Play 30-second orient clip before study sessions"
              value={includeListenStep}
              onValueChange={(v) => void persistIncludeListen(v)}
            />
            <SettingsSwitch
              label="Auto-skip daily mood check"
              description="Skip mood check before starting sessions"
              value={skipMoodCheck}
              onValueChange={(v) => void persistSkipMoodCheck(v)}
            />
          </View>
        </SettingsSection>

        {/* Display */}
        <SettingsSection
          icon={Eye}
          title="Display"
          description="Control how much notation and theory sessions show"
          defaultOpen={true}
        >
          <SettingsSegmented
            label="Notation complexity"
            description="Learner shows chords and a single-line melody; Intermediate is the standard view; Transcriber adds print and MusicXML export."
            options={OUTPUT_TIERS}
            value={outputTier}
            capitalizeOptions
            onValueChange={(value) => void persistOutputTier(value)}
          />
          <View className="mt-4 border-t border-wood-600/35 pt-4">
            <SettingsSegmented
              label="Playing hand"
              description="Mirror fretboards and chord diagrams for left-handed playing."
              options={GUITAR_HANDS}
              value={guitarHand}
              capitalizeOptions
              onValueChange={(value) => void persistGuitarHand(value)}
            />
          </View>
        </SettingsSection>

        {/* Tuning Settings */}
        <SettingsSection
          icon={Sliders}
          title="Tuning"
          description="Reference pitch for tuner features"
          defaultOpen={false}
        >
          <Text className="font-sans text-xs text-muted-light mb-2">A4 reference (Hz)</Text>
          <TextInput
            value={tuningHz}
            onChangeText={setTuningHz}
            keyboardType="decimal-pad"
            className="rounded-lg border border-wood-600/50 bg-wood-900/60 px-3 py-2 font-mono text-sm text-cream"
            placeholder="440"
            placeholderTextColor={colors.muted.brown}
          />
          <Button
            label="Save tuning"
            size="sm"
            haptic="light"
            onPress={() => void persistTuning()}
            className="mt-3 self-start"
          />
        </SettingsSection>

        {/* Style Focus */}
        <SettingsSection
          icon={Music}
          title="Style Focus"
          description="Your musical preferences for coach context"
          defaultOpen={false}
        >
          <Text className="font-sans text-xs text-muted-light mb-2">
            Short note (blues, fingerstyle, etc.)
          </Text>
          <TextInput
            value={styleFocus}
            onChangeText={setStyleFocus}
            className="rounded-lg border border-wood-600/50 bg-wood-900/60 px-3 py-2 font-sans text-sm text-cream"
            placeholder="e.g. slow blues phrasing"
            placeholderTextColor={colors.muted.brown}
          />
          <AnimatedPressable
            onPress={() => void persistStyle()}
            haptic="light"
            className="mt-3 self-start rounded-lg border border-wood-600/50 bg-wood-700/60 px-4 py-2"
            accessibilityRole="button"
          >
            <Text className="font-sans-medium text-sm text-cream">Save style focus</Text>
          </AnimatedPressable>
        </SettingsSection>

        {/* Metronome */}
        <SettingsSection
          icon={SettingsIcon}
          title="Metronome"
          description="Default metronome behavior"
          defaultOpen={false}
        >
          <SettingsSwitch
            label="Default metronome on"
            description="Enable metronome by default in Slow and Play screens"
            value={metronomeDefaultOn}
            onValueChange={(v) => void persistMetronome(v)}
          />
        </SettingsSection>

        {/* Voice & Coach Settings */}
        <SettingsSection
          icon={Music}
          title="Voice & Coach Settings"
          description="Audio feedback and AI coach personality settings"
          defaultOpen={true}
        >
          <SettingsSwitch
            label="Speak coach notes aloud"
            description="Reads coach notes at each session phase and after Play"
            value={voiceCoachEnabled}
            onValueChange={(v) => void persistVoiceCoachEnabled(v)}
          />
          <SettingsSlider
            label="Speech rate"
            description="0.7 (slower) — 1.2 (faster)"
            value={voiceCoachRate}
            min={0.7}
            max={1.2}
            step={0.05}
            onValueChange={(v) => void persistVoiceCoachRate(v)}
            formatValue={(v) => v.toFixed(2)}
          />
          <SettingsSegmented
            label="Voice character"
            description="Where supported by the platform"
            options={['default', 'female', 'male'] as const}
            value={voiceCoachGender}
            capitalizeOptions
            onValueChange={(g) => void persistVoiceCoachGender(g as VoiceGenderPref)}
          />
          <View className="mt-4 border-t border-wood-600/35 pt-4">
            <SettingsChips
              label="Coach Voice Style"
              description="Prompt style for future AI coach variants"
              options={COACH_VOICE_OPTIONS}
              value={coachVoice}
              onValueChange={(v) => { if (isCoachVoice(v)) void persistVoice(v) }}
            />
          </View>
        </SettingsSection>

        {/* Music Preferences */}
        <SettingsSection
          icon={User}
          title="Music Preferences"
          description="Your musical taste and experience level"
          defaultOpen={true}
        >
          <View className="mb-4">
            {experienceLevelSaved ? (
              <Text className="font-sans text-sm text-cream">
                Experience:{' '}
                <Text className="font-sans-medium capitalize text-amber-light">{experienceLevelSaved}</Text>
              </Text>
            ) : (
              <Text className="font-sans text-sm text-muted-light">
                Complete the style quiz to set your experience level
              </Text>
            )}
            {derivedTasteLabel ? (
              <Text className="mt-2 font-sans text-sm text-cream">
                Style lane: <Text className="font-sans-medium text-amber-light">{derivedTasteLabel}</Text>
              </Text>
            ) : (
              <Text className="mt-2 font-sans text-sm text-muted-light">No style preferences saved yet</Text>
            )}
          </View>
          <Button
            label="Update preferences"
            icon={<ChevronRight color={colors.wood[900]} size={18} strokeWidth={2} />}
            haptic="medium"
            onPress={() => router.push('/onboarding/taste-quiz?update=1')}
            accessibilityLabel="Update music preferences with style quiz"
            fullWidth
          />
        </SettingsSection>

        {/* Spotify */}
        <SettingsSection
          icon={Link2}
          title="Spotify"
          description="Connect for personalized recommendations"
          defaultOpen={true}
        >
          <View className="mb-4">
            <Text className="font-sans text-sm text-cream">
              {spotifyProfile !== null ? 'Connected' : 'Not connected'}
            </Text>
            {spotifyProfile !== null &&
              (spotifyProfile.top_artists.length > 0 || spotifyProfile.top_genres.length > 0) && (
                <Text className="mt-2 font-sans text-xs leading-4 text-muted-light" numberOfLines={4}>
                  {spotifyProfile.top_artists.slice(0, 5).join(' · ')}
                  {spotifyProfile.top_genres.length > 0
                    ? `\n${spotifyProfile.top_genres.slice(0, 6).join(', ')}`
                    : ''}
                </Text>
              )}
          </View>
          <View className="flex-row gap-2">
            <Button
              label="Connect"
              size="sm"
              haptic="medium"
              onPress={connectSpotify}
              containerClassName="flex-1"
            />
            <Button
              label="Disconnect"
              variant="secondary"
              size="sm"
              haptic="light"
              onPress={disconnectSpotify}
              containerClassName="flex-1"
            />
          </View>
        </SettingsSection>

        {/* Data Management */}
        <SettingsSection
          icon={Database}
          title="Data Management"
          description="Export or clear your practice data"
          defaultOpen={false}
        >
          <AnimatedPressable
            onPress={() => router.push('/settings/feedback')}
            haptic="light"
            className="mb-3 flex min-h-[44px] flex-row items-center justify-center gap-2 rounded-lg border border-wood-600/50 bg-wood-900/40 px-4 py-3"
            accessibilityRole="button"
            accessibilityLabel="Open feedback and correction history"
          >
            <MessageSquare color={colors.amber.accent} size={18} strokeWidth={2} />
            <Text className="font-sans-medium text-cream">Feedback & correction history</Text>
          </AnimatedPressable>
          <AnimatedPressable
            onPress={() => void exportJournal()}
            disabled={exportBusy}
            haptic="medium"
            className="mb-3 flex-row items-center justify-center gap-2 rounded-lg border border-amber-accent/50 bg-amber-accent/15 px-4 py-3 disabled:opacity-50"
            accessibilityRole="button"
          >
            <Download color={colors.amber.accent} size={18} strokeWidth={2} />
            <Text className="font-sans-medium text-amber-light">
              {exportBusy ? 'Preparing export…' : 'Export journal'}
            </Text>
          </AnimatedPressable>
          <AnimatedPressable
            onPress={confirmClear}
            haptic="heavy"
            className="flex-row items-center justify-center gap-2 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3"
            accessibilityRole="button"
          >
            <Trash2 color={colors.danger} size={18} strokeWidth={2} />
            <Text className="font-sans-medium text-danger">Clear all practice data…</Text>
          </AnimatedPressable>
        </SettingsSection>

        {/* Privacy */}
        <SettingsSection
          icon={ShieldCheck}
          title="Privacy"
          description="Control anonymous local practice analytics"
          defaultOpen={true}
        >
          <SettingsSwitch
            label="Share practice data"
            description="Anonymous local events help improve practice features. Opt out anytime; existing data stays on this device."
            value={analyticsEnabled}
            onValueChange={(v) => void persistAnalyticsEnabled(v)}
          />
          <AnimatedPressable
            onPress={() => router.push('/settings/analytics')}
            haptic="light"
            className="mt-4 flex min-h-[44px] flex-row items-center gap-3 rounded-lg border border-wood-600/50 bg-wood-900/40 p-3"
            accessibilityRole="button"
            accessibilityLabel="Open practice insights"
          >
            <BarChart3 color={colors.amber.accent} size={20} strokeWidth={2} />
            <View className="flex-1">
              <Text className="font-sans-medium text-sm text-cream">Practice insights</Text>
              <Text className="mt-0.5 font-sans text-xs text-muted-light">
                Session consistency, practice time, and top songs
              </Text>
            </View>
            <ChevronRight color={colors.muted.light} size={18} strokeWidth={2} />
          </AnimatedPressable>
          <AnimatedPressable
            onPress={() => void exportAnalyticsCsv()}
            disabled={analyticsExportBusy || analyticsEventCount === 0}
            haptic="medium"
            className="mt-3 flex min-h-[44px] flex-row items-center justify-center gap-2 rounded-lg border border-amber-accent/50 bg-amber-accent/15 px-4 py-3 disabled:opacity-50"
            accessibilityRole="button"
            accessibilityLabel="Export my data"
          >
            <Download color={colors.amber.accent} size={18} strokeWidth={2} />
            <Text className="font-sans-medium text-amber-light">
              {analyticsExportBusy ? 'Preparing export…' : 'Export my data'}
            </Text>
          </AnimatedPressable>
          <Text className="mt-2 font-sans text-xs text-muted-light">
            {analyticsEventCount === 0
              ? 'No local analytics events yet. Events appear after you practice.'
              : `${analyticsEventCount} local event${analyticsEventCount === 1 ? '' : 's'} stored on this device.`}
          </Text>
        </SettingsSection>
      </ScrollView>
    </SafeAreaView>
  )
}
