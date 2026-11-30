import type { ReviewFrame } from './types'

/** Use recorded frames only: never interpolate economy or invent second-level precision. */
export function sampleReviewInterval(frames: ReviewFrame[], start: number, end: number) {
  const ordered = frames
    .filter((frame) => frame.timestamp >= start && frame.timestamp <= end)
    .sort((a, b) => a.timestamp - b.timestamp)
  const first = ordered[0]
  const last = ordered.at(-1)
  if (!first || !last || first.timestamp === last.timestamp) return null
  const delta = (id: number, metric: 'gold' | 'cs' | 'xp' | 'damage') => {
    const before = first.players[id]?.[metric]
    const after = last.players[id]?.[metric]
    return before == null || after == null ? null : after - before
  }
  return { start: first.timestamp, end: last.timestamp, delta }
}
