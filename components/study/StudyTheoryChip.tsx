import { Text, View } from 'react-native'

import { ChordDiagram } from '@/components/ChordDiagram'
import { ChordPositionSelector } from '@/components/ChordPositionSelector'
import { formatChordDisplay } from '@/src/music/chordVoicing'
import type { TheoryAnnotation } from '@/src/session/useTheoryAnnotation'

export type StudyTheoryChipProps = {
  theoryAnnotation: TheoryAnnotation | null
  isLearner: boolean
  chordPosIndex: number
  onChordPosIndexChange: (index: number) => void
}

export function StudyTheoryChip({
  theoryAnnotation,
  isLearner,
  chordPosIndex,
  onChordPosIndexChange,
}: StudyTheoryChipProps) {
  if (!theoryAnnotation || !theoryAnnotation.chordName || theoryAnnotation.chordName === 'N') {
    return null
  }

  return (
    <View className="flex-row items-center gap-3 px-2 py-1">
      <ChordDiagram
        name={theoryAnnotation.chordName}
        size="md"
        positionIndex={chordPosIndex}
      />
      {isLearner ? (
        <Text className="flex-1 font-serif text-2xl text-amber-light">
          {formatChordDisplay(theoryAnnotation.chordName)}
        </Text>
      ) : (
        <View className="flex-1">
          <Text className="font-serif text-md text-cream">
            {theoryAnnotation.romanNumeral}
          </Text>
          <Text className="font-sans text-xs text-muted-brown">
            {theoryAnnotation.chordFunction}
          </Text>
          <ChordPositionSelector
            chordSymbol={theoryAnnotation.chordName}
            currentIndex={chordPosIndex}
            onPositionChange={onChordPosIndexChange}
          />
        </View>
      )}
    </View>
  )
}
