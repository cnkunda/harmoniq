/**
 * Pure jam derivations extracted from `app/(tabs)/jam/index.tsx` (Commit 23).
 */
export type InferenceConfidence = 'low' | 'medium' | 'high'

export function confidenceFromMatchScore(score: number): InferenceConfidence {
  if (score >= 0.72) return 'high'
  if (score >= 0.5) return 'medium'
  return 'low'
}

export type ActivePlanJamSlot = {
  slot_type?: string
  title?: string | null
} | null

/** The final plan step is often `free_jam`; surface its completion on the jam screen. */
export function resolveActivePlanJamSlot(
  plan: { slots?: ReadonlyArray<{ slot_type?: string; title?: string | null }> } | null | undefined,
  slotIndex: number,
): ActivePlanJamSlot {
  const slots = plan?.slots
  if (!slots?.length) return null
  const slot = slots[slotIndex]
  return slot?.slot_type === 'free_jam' ? slot : null
}

export function isFinalPlanStep(
  plan: { slots?: ReadonlyArray<unknown> } | null | undefined,
  slotIndex: number,
): boolean {
  return slotIndex === (plan?.slots?.length ?? 0) - 1
}
