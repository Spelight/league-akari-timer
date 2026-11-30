import { describe, expect, it } from 'vitest'

import { sampleReviewInterval } from './timeline'
import type { ReviewFrame } from './types'

describe('recorded review intervals', () => {
  const frames: ReviewFrame[] = [0, 60000, 120000].map((timestamp, index) => ({
    timestamp,
    players: { 1: { gold: 500 + index * 200, cs: index * 6, xp: null, damage: 0 } }
  }))
  it('uses actual samples inside the requested interval without extrapolating', () => {
    const result = sampleReviewInterval([...frames].reverse(), 10000, 130000)!
    expect([result.start, result.end]).toEqual([60000, 120000])
    expect(result.delta(1, 'gold')).toBe(200)
    expect(result.delta(1, 'damage')).toBe(0)
    expect(result.delta(1, 'xp')).toBeNull()
    expect(result.delta(2, 'gold')).toBeNull()
  })
  it('does not claim a phase delta from a single sample or a missing phase', () => {
    expect(sampleReviewInterval(frames, 90000, 120000)).toBeNull()
    expect(sampleReviewInterval(frames, 1500000, Infinity)).toBeNull()
  })
})
