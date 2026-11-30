import { describe, expect, it } from 'vitest'
import { comparisonScale, formatMetric, historyExtent, symmetricGoldExtent } from './model'

describe('review chart data contracts', () => {
  it('keeps missing values distinct from a measured zero', () => {
    expect(formatMetric(null, 'en')).toBe('—')
    expect(formatMetric(0, 'en')).toBe('0')
    expect(comparisonScale({ key: 'cs', label: 'CS', self: 0, opponent: null }, 'self')).toBeNull()
    expect(comparisonScale({ key: 'cs', label: 'CS', self: 0, opponent: 0 }, 'self')).toBe(0)
  })
  it('shows participation as a percentage and shares each axis scale', () => {
    expect(formatMetric(0.43, 'en', true)).toBe('43%')
    const row = { key: 'gold', label: 'Gold', self: 400, opponent: 500 }
    expect(comparisonScale(row, 'self')).toBe(0.8)
    expect(comparisonScale(row, 'opponent')).toBe(1)
  })
  it('keeps percentage baselines within 0 to 100 percent', () => {
    expect(
      historyExtent({
        metric: 'killParticipation',
        current: 0.8,
        median: 0.5,
        lowerQuartile: 0.4,
        upperQuartile: 0.6,
        recentMedian: null,
        priorMedian: null,
        count: 20
      })
    ).toBe(1)
  })
  it('keeps both lead and deficit within a symmetric gold axis', () => {
    expect(symmetricGoldExtent([0, -12500, 3000])).toBe(20000)
    expect(symmetricGoldExtent([0, 0])).toBe(1000)
  })
  it('includes the current outlier in the historical plot without clipping it', () => {
    const extent = historyExtent({
      metric: 'deaths',
      current: 14,
      median: 4,
      lowerQuartile: 2,
      upperQuartile: 6,
      recentMedian: 4,
      priorMedian: 5,
      count: 20
    })
    expect(extent).toBeGreaterThan(14)
  })
})
