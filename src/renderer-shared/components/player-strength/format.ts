export function rankLabel(value: number | null, t: (key: string) => string) {
  if (value === null) return '—'
  const rank = Math.max(0, Math.min(28, Math.round(value)))
  if (rank === 28) return t('strength.rank.master')
  return `${t(`strength.rank.${['iron', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond'][Math.floor(rank / 4)]}`)} ${['IV', 'III', 'II', 'I'][rank % 4]}`
}
export function numberLabel(value: number | null, unit = 'number') {
  if (value === null) return '—'
  if (unit === 'percent') return `${(value * 100).toFixed(1)}%`
  return value.toLocaleString(undefined, { maximumFractionDigits: unit === 'perMinute' ? 2 : 1 })
}
