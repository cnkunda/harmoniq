import { describe, expect, it } from 'vitest'

import {
  confidenceFromMatchScore,
  isFinalPlanStep,
  resolveActivePlanJamSlot,
} from '@/src/jam/jamDerivations'

describe('jamDerivations', () => {
  it('maps match scores to confidence bands', () => {
    expect(confidenceFromMatchScore(0.72)).toBe('high')
    expect(confidenceFromMatchScore(0.71)).toBe('medium')
    expect(confidenceFromMatchScore(0.5)).toBe('medium')
    expect(confidenceFromMatchScore(0.49)).toBe('low')
  })

  it('returns the active slot only when it is a free jam', () => {
    const plan = { slots: [{ slot_type: 'warmup' }, { slot_type: 'free_jam', title: 'Jam' }] }
    expect(resolveActivePlanJamSlot(plan, 0)).toBeNull()
    expect(resolveActivePlanJamSlot(plan, 1)).toEqual({ slot_type: 'free_jam', title: 'Jam' })
    expect(resolveActivePlanJamSlot(null, 0)).toBeNull()
  })

  it('detects the final plan step', () => {
    expect(isFinalPlanStep({ slots: [1, 2] }, 1)).toBe(true)
    expect(isFinalPlanStep({ slots: [1, 2] }, 0)).toBe(false)
    expect(isFinalPlanStep(null, 0)).toBe(false)
  })
})
