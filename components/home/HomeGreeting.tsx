import { Text, View } from 'react-native'

import { getGreeting } from '@/src/home/homeDerivations'

export function HomeGreeting() {
  return (
    <View className="mb-10 mt-2">
      <Text className="mb-1 font-serif text-3xl text-cream">{getGreeting()}</Text>
      <Text className="font-sans text-base text-muted-brown">Ready to play?</Text>
    </View>
  )
}
