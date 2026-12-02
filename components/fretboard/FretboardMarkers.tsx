import { useEffect, useMemo } from 'react'
import { Text, View } from 'react-native'
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import { spring } from '@/src/constants/animations'
import { colors } from '@/src/constants/colors'
import { flashPeakColorForMidi } from '@/src/music/fretboardGeometry'

export const FINGER_COLORS: Record<number, { fill: string; border: string }> = {
  1: { ...colors.finger.one },
  2: { ...colors.finger.two },
  3: { ...colors.finger.three },
  4: { ...colors.finger.four },
}

export function SelectedMarker({ flashMidi }: { flashMidi: number | null }) {
  const scale = useSharedValue(1)
  const colorPulse = useSharedValue(0)
  const peakFill = useMemo(() => flashPeakColorForMidi(flashMidi), [flashMidi])

  useEffect(() => {
    scale.value = 1
    colorPulse.value = 0
    scale.value = withSequence(withSpring(1.45, spring.snappy), withSpring(1, spring.gentle))
    colorPulse.value = withSequence(
      withTiming(1, { duration: 100, easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: 340, easing: Easing.in(Easing.quad) }),
    )
  }, [scale, colorPulse, peakFill])

  const dotStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    backgroundColor: interpolateColor(colorPulse.value, [0, 1], [colors.amber.accent, peakFill]),
    borderColor: interpolateColor(colorPulse.value, [0, 1], [colors.amber.light, colors.ivory]),
  }))

  const ringStyle = useAnimatedStyle(() => ({
    opacity: interpolate(colorPulse.value, [0, 0.15, 1], [0, 0.55, 0.9]),
    transform: [{ scale: interpolate(colorPulse.value, [0, 1], [0.85, 1.75]) }],
  }))

  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', width: 28, height: 28 }}>
      <Animated.View
        style={[
          ringStyle,
          {
            position: 'absolute',
            width: 20,
            height: 20,
            borderRadius: 10,
            borderWidth: 2,
            borderColor: colors.amber.light,
          },
        ]}
      />
      <Animated.View
        style={[
          dotStyle,
          {
            width: 16,
            height: 16,
            borderRadius: 8,
            borderWidth: 2,
            shadowColor: colors.wood[900],
            shadowOpacity: 0.22,
            shadowRadius: 3,
            shadowOffset: { width: 0, height: 1 },
          },
        ]}
      />
    </View>
  )
}

export function GuideMarker({
  finger,
  isActive,
  overlayLabel,
}: {
  finger?: 1 | 2 | 3 | 4
  isActive?: boolean
  overlayLabel?: string | null | undefined
}) {
  const fc = finger ? FINGER_COLORS[finger] : { fill: colors.amber.accent, border: colors.amber.accent }
  const scaleVal = useSharedValue(1)
  const pulseAnim = useSharedValue(0)

  useEffect(() => {
    scaleVal.value = 1
    pulseAnim.value = 0
    if (isActive) {
      scaleVal.value = withSequence(withSpring(1.25, spring.snappy), withSpring(1.1, spring.gentle))
      pulseAnim.value = withSequence(
        withTiming(1, { duration: 150, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 300, easing: Easing.in(Easing.quad) }),
      )
    }
  }, [isActive, scaleVal, pulseAnim])

  const containerStyle = useAnimatedStyle(() => ({ transform: [{ scale: scaleVal.value }] }))
  const ringStyle = useAnimatedStyle(() => ({
    opacity: isActive ? interpolate(pulseAnim.value, [0, 0.5, 1], [0.6, 0.9, 0.6]) : 0.4,
    transform: [{ scale: isActive ? interpolate(pulseAnim.value, [0, 1], [1, 1.4]) : 1 }],
  }))

  const displayContent = overlayLabel ?? (finger ? finger.toString() : null)
  const fontSize = overlayLabel && overlayLabel.length > 1 ? 8 : 10

  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', width: 28, height: 28 }}>
      <Animated.View
        style={[
          ringStyle,
          {
            position: 'absolute',
            width: 22,
            height: 22,
            borderRadius: 11,
            borderWidth: 2,
            borderColor: fc.border,
            backgroundColor: fc.fill + '40',
          },
        ]}
      />
      <Animated.View
        style={[
          containerStyle,
          {
            width: 18, height: 18, borderRadius: 9,
            backgroundColor: fc.fill, borderWidth: 1.5, borderColor: fc.border,
            alignItems: 'center', justifyContent: 'center',
            shadowColor: colors.wood[900], shadowOpacity: 0.2, shadowRadius: 2, shadowOffset: { width: 0, height: 1 },
          },
        ]}
      >
        {displayContent && (
          <Text style={{ fontSize, fontWeight: '700', color: colors.wood[900] }}>
            {displayContent}
          </Text>
        )}
      </Animated.View>
    </View>
  )
}
