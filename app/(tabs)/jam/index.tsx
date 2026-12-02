import { ScrollView } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { JamSummaryModal } from '@/components/JamSummaryModal'
import { WoodGradient } from '@/components/WoodGradient'
import {
  JamBanners,
  JamControls,
  JamDiagnosticsCard,
  JamHeader,
  JamLiveView,
  JamSetupPanel,
} from '@/components/jam'
import { useJamSession } from '@/components/jam/useJamSession'
import { useTabContentInset } from '@/src/layout/useTabContentInset'

export default function JamScreen() {
  const tabInset = useTabContentInset()
  const session = useJamSession()

  return (
    <WoodGradient className="flex-1">
      <SafeAreaView className="flex-1" edges={['top', 'left', 'right']}>
        <ScrollView
          className="flex-1 px-5"
          contentContainerStyle={{ flexGrow: 1, paddingBottom: tabInset }}
          showsVerticalScrollIndicator={false}
        >
          <JamHeader session={session} />
          <JamBanners session={session} />
          {!session.isJamming ? <JamSetupPanel session={session} /> : null}
          {!session.isJamming && session.lastJamDiagnostics ? <JamDiagnosticsCard session={session} /> : null}
          {session.isJamming ? <JamLiveView session={session} /> : null}
          <JamControls session={session} />
        </ScrollView>
      </SafeAreaView>
      <JamSummaryModal
        visible={session.summaryModal != null}
        status={session.summaryModal?.status ?? 'skipped'}
        bundle={session.summaryModal?.bundle ?? null}
        coachSummary={session.summaryModal?.coachSummary ?? ''}
        phrases={session.summaryModal?.phrases ?? []}
        track={session.summaryModal?.track ?? null}
        onClose={() => session.setSummaryModal(null)}
        onPracticePhrase={(feedback, metrics) =>
          session.practicePhrase(feedback.phrase_index, metrics.backing_start_ms, metrics.backing_end_ms)
        }
      />
    </WoodGradient>
  )
}
