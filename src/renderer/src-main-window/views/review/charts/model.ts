import type { HistoryComparison, ReviewMetric } from '@shared/review/types'

export interface ComparisonRow {
  key: string
  label: string
  self: number | null
  opponent: number | null
  percent?: boolean
  lowerBetter?: boolean
}

export const isMeasured = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value)

export function formatMetric(value: number | null, locale: string, percent = false) {
  if (!isMeasured(value)) return '—'
  return new Intl.NumberFormat(locale, {
    style: percent ? 'percent' : 'decimal',
    maximumFractionDigits: percent ? 1 : 2
  }).format(value)
}

export const isPercent = (metric: ReviewMetric) =>
  metric === 'killParticipation' || metric === 'damageShare'

/** Each axis has its own shared scale; it is a comparison of measured values, not a score. */
export function comparisonScale(row: ComparisonRow, side: 'self' | 'opponent') {
  if (!isMeasured(row.self) || !isMeasured(row.opponent)) return null
  const maximum = Math.max(Math.abs(row.self), Math.abs(row.opponent))
  return maximum === 0 ? 0 : Math.abs(row[side]!) / maximum
}

export function historyExtent(item: HistoryComparison) {
  const values = [item.current, item.median, item.lowerQuartile, item.upperQuartile].filter(
    isMeasured
  )
  const high = Math.max(0, ...values)
  if (isPercent(item.metric)) return 1
  return high === 0 ? 1 : high * 1.15
}

export function symmetricGoldExtent(values: number[]) {
  const high = Math.max(1000, ...values.map(Math.abs))
  const unit = 10 ** Math.floor(Math.log10(high))
  return Math.ceil(high / unit) * unit
}
