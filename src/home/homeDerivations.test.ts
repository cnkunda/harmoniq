import { describe, expect, it } from 'vitest'

import type { HomeSuggestion, LessonListRow } from '@/src/db/types'
import {
  buildRecentItems,
  buildSongFocusHint,
  buildSongPickerRows,
  computeValidPlanSlotIndex,
  getGreeting,
  relativeDateLabel,
  resolveRecommendedMinutes,
  shouldShowPracticeModeTabs,
} from '@/src/home/homeDerivations'

const NOW = new Date('2026-10-26T12:00:00.000Z')

function lesson(jobId: string, title: string, analyzedDaysAgo: number, sectionCount = 4): LessonListRow {
  return {
    job_id: jobId,
    song_title: title,
    artist: 'Artist',
    analyzed_at: new Date(NOW.getTime() - analyzedDaysAgo * 24 * 60 * 60 * 1000).toISOString(),
    section_count: sectionCount,
  }
}

describe('homeDerivations', () => {
  it('greets by time of day', () => {
    expect(getGreeting(new Date('2026-10-26T08:00:00'))).toBe('Good morning')
    expect(getGreeting(new Date('2026-10-26T14:00:00'))).toBe('Good afternoon')
    expect(getGreeting(new Date('2026-10-26T20:00:00'))).toBe('Good evening')
  })

  it('labels relative dates', () => {
    expect(relativeDateLabel(NOW, NOW)).toBe('Today')
    expect(relativeDateLabel(new Date(NOW.getTime() - 24 * 60 * 60 * 1000), NOW)).toBe('Yesterday')
    expect(relativeDateLabel(new Date(NOW.getTime() - 3 * 24 * 60 * 60 * 1000), NOW)).toBe('3 days ago')
    expect(relativeDateLabel('not-a-date', NOW)).toBe('Today')
  })

  it('keeps the plan slot index only when plan shapes match', () => {
    const slots = [{ lesson_ref: 'a' }]
    expect(computeValidPlanSlotIndex({ practicePlan: { slots }, currentPlan: { slots }, planSlotIndex: 0 })).toBe(0)
    expect(computeValidPlanSlotIndex({ practicePlan: { slots }, currentPlan: { slots: [{ lesson_ref: 'b' }] }, planSlotIndex: 0 })).toBe(0)
    expect(computeValidPlanSlotIndex({ practicePlan: null, currentPlan: { slots }, planSlotIndex: 2 })).toBe(0)
  })

  it('builds song-picker rows with recency and section metadata', () => {
    const rows = buildSongPickerRows({
      lessons: [lesson('a', 'Blackbird', 1)],
      sessions: [],
      suggestion: null,
      now: NOW,
    })
    expect(rows[0]).toMatchObject({ jobId: 'a', title: 'Blackbird', rightMeta: '4 sections' })
    expect(rows[0]?.meta).toContain('Not practiced yet')
  })

  it('builds focus hints from suggestions', () => {
    const ready = {
      kind: 'ready',
      node: { label: 'Bend accuracy', id: 'bend_accuracy' },
      song: { song_title: 'Blackbird', section_label: 'Verse' },
    } as unknown as HomeSuggestion
    expect(buildSongFocusHint(ready)).toBe('Suggested focus: Bend accuracy')
    expect(buildSongFocusHint({ kind: 'cold_start' } as unknown as HomeSuggestion)).toBeNull()
  })

  it('builds recent items sorted newest first without empty titles', () => {
    const items = buildRecentItems(
      [lesson('old', 'Old', 5), lesson('new', 'New', 1), lesson('none', '  ', 0)],
      NOW,
    )
    expect(items.map((i) => i.jobId)).toEqual(['new', 'old'])
  })

  it('resolves recommended minutes and tab visibility', () => {
    expect(resolveRecommendedMinutes({ total_duration_seconds: 1500 })).toBe(25)
    expect(resolveRecommendedMinutes(null)).toBe(15)
    expect(shouldShowPracticeModeTabs({ kind: 'cold_start' } as unknown as HomeSuggestion, 1)).toBe(true)
    expect(shouldShowPracticeModeTabs({ kind: 'cold_start' } as unknown as HomeSuggestion, 0)).toBe(false)
  })
})
