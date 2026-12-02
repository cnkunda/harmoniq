import { View } from 'react-native'

import { Button } from '@/components/Button'
import type { JamSession } from '@/components/jam/useJamSession'

export function JamControls({ session }: { session: JamSession }) {
  const { isJamming, busy, stopAndSave, attemptStartJam, router } = session

  return (
    <View className="gap-2 pb-4">
      {isJamming ? (
        <Button
          label={busy ? 'Saving…' : 'Stop & Save'}
          variant="secondary"
          haptic="medium"
          onPress={() => void stopAndSave()}
          disabled={busy}
          loading={busy}
          fullWidth
        />
      ) : (
        <Button
          label={busy ? 'Starting…' : 'Start Jamming'}
          haptic="medium"
          onPress={() => void attemptStartJam()}
          disabled={busy}
          loading={busy}
          fullWidth
        />
      )}
      <Button
        label="Back"
        variant="secondary"
        haptic="light"
        onPress={() => router.back()}
        fullWidth
      />
    </View>
  )
}
