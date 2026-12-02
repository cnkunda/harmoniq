import { useEffect, useState } from 'react'

import { fetchTheoryAnnotation } from '@/src/api/analyze'
import { getChordFunction } from '@/src/music/chordFunction'
import type { LessonJSON } from '@/src/types'
import { getLessonWideChordEvents } from '@/src/utils/lessonChordTimeline'
import { createLogger } from '@/src/utils/logger'

const log = createLogger('[Theory]')

export type TheoryAnnotation = {
  chordName: string
  chordFunction: string
  romanNumeral: string
  rationale: string
}

/**
 * Debounced (500 ms) theory annotation for the chord under the playback cursor.
 * Extracted from `app/session/study.tsx` (Commit 23) with no behavior change.
 */
export function useTheoryAnnotation(args: {
  lesson: LessonJSON | null | undefined
  positionSec: number
  sectionChordTimeline?: unknown
}): TheoryAnnotation | null {
  const { lesson, positionSec, sectionChordTimeline } = args
  const [annotation, setAnnotation] = useState<TheoryAnnotation | null>(null)

  useEffect(() => {
    const updateTheoryAnnotation = async () => {
      // Use lesson-wide chord events so theory annotations track across section boundaries
      const chordEvents = getLessonWideChordEvents(lesson)
      if (!chordEvents || !lesson?.key) return

      // Find current chord based on playback position
      const currentChordEvent = chordEvents
        .slice()
        .reverse()
        .find((event) => event.timestamp <= positionSec)

      if (!currentChordEvent || currentChordEvent.chord === 'N') {
        setAnnotation(null)
        return
      }

      // Get chord function
      const chordFunction = getChordFunction(lesson.key, currentChordEvent.chord)
      if (!chordFunction) {
        setAnnotation(null)
        return
      }

      // Fetch theory rationale from backend
      try {
        const response = await fetchTheoryAnnotation({
          key: lesson.key,
          chord: currentChordEvent.chord,
          chord_function: chordFunction.roman,
        })
        setAnnotation({
          chordName: currentChordEvent.chord,
          chordFunction: chordFunction.label,
          romanNumeral: chordFunction.roman,
          rationale: response.rationale,
        })
      } catch (e) {
        log.error('Failed to fetch theory annotation:', e)
        // Set fallback annotation without rationale
        setAnnotation({
          chordName: currentChordEvent.chord,
          chordFunction: chordFunction.label,
          romanNumeral: chordFunction.roman,
          rationale: 'This chord functions as ' + chordFunction.label.toLowerCase() + ' in the key.',
        })
      }
    }

    // Debounce the annotation fetch to avoid excessive API calls
    const timeoutId = setTimeout(() => {
      void updateTheoryAnnotation()
    }, 500)

    return () => clearTimeout(timeoutId)
  }, [positionSec, sectionChordTimeline, lesson?.chord_timeline, lesson?.key])

  return annotation
}
