import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import { analyzeReview } from './analysis'
import { normalizeReview } from './normalize'
import { reviewDatasetSchema } from './schema'
import type { ArchiveInput } from './types'

const root = resolve('src/shared/test-fixtures/api/snapshots/2026-05-16-tencent-hn10')
const read = (path: string) => JSON.parse(readFileSync(resolve(root, path), 'utf8'))
const inputs: ArchiveInput[] = []
for (const name of readdirSync(resolve(root, 'lcu/match-history/games'))) {
  if (!name.endsWith('.json')) continue
  const data = read(`lcu/match-history/games/${name}`)
  const timeline = read(`lcu/match-history/timelines/${name}`)
  inputs.push({
    serverId: 'TENCENT_HN10',
    gameId: data.gameId,
    summary: { source: 'lcu', gameId: data.gameId, data },
    details: { source: 'lcu', gameId: data.gameId, data: timeline }
  })
}
const seen = new Set<number>()
for (const name of readdirSync(resolve(root, 'sgp/match-history-query'))) {
  if (!name.endsWith('.json')) continue
  for (const data of read(`sgp/match-history-query/${name}`).games ?? []) {
    if (!data.json || seen.has(data.json.gameId)) continue
    seen.add(data.json.gameId)
    inputs.push({
      serverId: 'TENCENT_HN10',
      gameId: data.json.gameId,
      summary: { source: 'sgp', gameId: data.json.gameId, data }
    })
  }
}

describe('captured Tencent response compatibility (May 2026)', () => {
  it.each(inputs.map((input, index) => ({ input, index, source: input.summary.source })))(
    '$source response $index normalizes and generates an evidence-bound report',
    ({ input }) => {
      const dataset = normalizeReview(input, 1_800_000_000_000)
      expect(reviewDatasetSchema.safeParse(dataset).success).toBe(true)
      const report = analyzeReview(dataset, [])
      expect(report.players).toHaveLength(dataset.players.length)
      for (const player of report.players) {
        expect(player.history.every((metric) => metric.count === 0)).toBe(true)
        expect(player.focus).toBeNull()
        expect(
          player.findings
            .flatMap((f) => f.eventIds)
            .every((id) => dataset.events.some((e) => e.id === id))
        ).toBe(true)
      }
    }
  )
})
