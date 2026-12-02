import { Text, View } from 'react-native'

import type { JamSession } from '@/components/jam/useJamSession'

export function JamDiagnosticsCard({ session }: { session: JamSession }) {
  const diagnostics = session.lastJamDiagnostics
  if (!diagnostics) return null

  return (
    <View className="mb-3 rounded-xl border border-wood-700/45 bg-wood-800/45 px-4 py-3">
      <Text className="font-sans-medium text-xs uppercase tracking-wide text-muted-brown">Last jam diagnostics</Text>
      <Text className="mt-1 font-sans text-sm text-cream">
        {diagnostics.inferredScale ?? 'No clear scale detected'} · confidence {diagnostics.confidence}
      </Text>
      <Text className="mt-1 font-sans text-xs text-muted-light">
        {diagnostics.tags.length > 0
          ? `tags: ${diagnostics.tags.join(', ')}`
          : 'tags: stable signal, usable map'}
      </Text>
      {diagnostics.summaryBundle ? (
        <View className="mt-3 border-t border-wood-700/40 pt-3">
          {diagnostics.summaryBundle.coach_summary ? (
            <Text className="font-sans text-sm leading-relaxed text-cream/80">
              {diagnostics.summaryBundle.coach_summary}
            </Text>
          ) : null}
          {diagnostics.summaryBundle.coach_strengths.length > 0 ? (
            <Text className="mt-1 font-sans text-xs text-amber-light/80">
              Strengths: {diagnostics.summaryBundle.coach_strengths.join(', ')}
            </Text>
          ) : null}
          {diagnostics.summaryBundle.coach_focus_areas.length > 0 ? (
            <Text className="mt-1 font-sans text-xs text-muted-light">
              Focus: {diagnostics.summaryBundle.coach_focus_areas.join(', ')}
            </Text>
          ) : null}
          {diagnostics.summaryBundle.coach_next_step ? (
            <Text className="mt-1 font-sans text-xs text-amber-light/70">
              Next: {diagnostics.summaryBundle.coach_next_step}
            </Text>
          ) : null}
          {diagnostics.summaryBundle.vocabulary_patterns.length > 0 ? (
            <Text className="mt-1 font-sans text-xs text-muted-light">
              Patterns: {diagnostics.summaryBundle.vocabulary_patterns.map((p) => p.description).join('; ')}
            </Text>
          ) : null}
          <Text className="mt-1 font-sans text-xs text-muted-light/70">
            {diagnostics.summaryBundle.phrase_count} phrases · {diagnostics.summaryBundle.total_notes} notes · diversity {(diagnostics.summaryBundle.vocabulary_diversity * 100).toFixed(0)}%
          </Text>
        </View>
      ) : null}
    </View>
  )
}
