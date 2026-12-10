import type { Dimension, Position, RankRange } from './types'

export const DAY = 86_400_000
export const WEIGHTS: Record<Position, Record<Dimension, number>> = {
  TOP: { lane: 0.35, conversion: 0.25, survival: 0.15, teamwork: 0.2, vision: 0.05 },
  JUNGLE: { lane: 0.2, conversion: 0.15, survival: 0.15, teamwork: 0.4, vision: 0.1 },
  MIDDLE: { lane: 0.3, conversion: 0.25, survival: 0.15, teamwork: 0.2, vision: 0.1 },
  BOTTOM: { lane: 0.35, conversion: 0.3, survival: 0.15, teamwork: 0.15, vision: 0.05 },
  UTILITY: { lane: 0.05, conversion: 0.05, survival: 0.15, teamwork: 0.35, vision: 0.4 }
}
export const clamp = (n: number, min = -1, max = 1) => Math.max(min, Math.min(max, n))
export const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
export const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
export const ratio = (a: number | null, b: number | null) =>
  a !== null && b !== null && b > 0 ? a / b : null
export function contrast(a: number | null, b: number | null, negative = false) {
  if (a === null || b === null) return null
  return (
    (negative ? -1 : 1) *
    (a === 0 && b === 0 ? 0 : clamp((2 * (a - b)) / (Math.abs(a) + Math.abs(b))))
  )
}
export function weightedQuantile(values: { value: number; weight: number }[], quantile: number) {
  const sorted = values.filter((v) => v.weight > 0).toSorted((a, b) => a.value - b.value)
  if (!sorted.length) return null
  const target = sorted.reduce((a, b) => a + b.weight, 0) * quantile
  let sum = 0
  for (const v of sorted) {
    sum += v.weight
    if (sum >= target) return v.value
  }
  return sorted.at(-1)!.value
}
export function trimmedMean(values: { value: number; weight: number }[]) {
  if (!values.length) return null
  const lo = weightedQuantile(values, 0.1)!,
    hi = weightedQuantile(values, 0.9)!
  return (
    values.reduce((sum, v) => sum + clamp(v.value, lo, hi) * v.weight, 0) /
    values.reduce((sum, v) => sum + v.weight, 0)
  )
}
export function median(values: number[]) {
  if (!values.length) return null
  const sorted = values.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}
export function rankOrdinal(tier: string | null, division: string | null): number | null {
  if (!tier) return null
  if (['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(tier)) return 28
  const t = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND'].indexOf(tier)
  const d = ['IV', 'III', 'II', 'I'].indexOf(division || '')
  return t < 0 || d < 0 ? null : t * 4 + d
}
export function makeRange(center: number, values: { value: number; weight: number }[]): RankRange {
  return {
    center: clamp(center, 0, 28),
    lower: clamp(Math.min(center - 2, weightedQuantile(values, 0.1) ?? center - 2), 0, 28),
    upper: clamp(Math.max(center + 2, weightedQuantile(values, 0.9) ?? center + 2), 0, 28)
  }
}
