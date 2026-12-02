import { act, renderHook } from '@testing-library/react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchTheoryAnnotation } from '@/src/api/analyze'
import type { LessonJSON } from '@/src/types'
import { useTheoryAnnotation } from '@/src/session/useTheoryAnnotation'

vi.mock('@/src/api/analyze', () => ({
  fetchTheoryAnnotation: vi.fn(async () => ({ rationale: 'Tonic home' })),
}))

const fetchMock = vi.mocked(fetchTheoryAnnotation)

const LESSON = {
  key: 'C major',
  chord_timeline: { events: [{ timestamp: 0, chord: 'C:maj' }] },
} as unknown as LessonJSON

describe('useTheoryAnnotation', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock.mockReset()
    fetchMock.mockResolvedValue({ rationale: 'Tonic home' })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('debounces then annotates the chord under the cursor', async () => {
    const { result } = await renderHook(() =>
      useTheoryAnnotation({ lesson: LESSON, positionSec: 1 }),
    )

    await act(async () => {
      vi.advanceTimersByTime(500)
    })

    expect(fetchMock).toHaveBeenCalledWith({
      key: 'C major',
      chord: 'C:maj',
      chord_function: 'I',
    })
    expect(result.current?.rationale).toBe('Tonic home')
    expect(result.current?.romanNumeral).toBe('I')
  })

  it('falls back to a local rationale when the request fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'))

    const { result } = await renderHook(() =>
      useTheoryAnnotation({ lesson: LESSON, positionSec: 1 }),
    )

    await act(async () => {
      vi.advanceTimersByTime(500)
    })

    expect(result.current?.chordName).toBe('C:maj')
    expect(result.current?.rationale).toContain('functions as')
  })

  it('clears the annotation when no chord is active', async () => {
    const lesson = {
      key: 'C major',
      chord_timeline: { events: [{ timestamp: 10, chord: 'C:maj' }] },
    } as unknown as LessonJSON

    const { result } = await renderHook(() =>
      useTheoryAnnotation({ lesson, positionSec: 1 }),
    )

    await act(async () => {
      vi.advanceTimersByTime(500)
    })

    expect(result.current).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
