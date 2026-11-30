import { describe, expect, it } from 'vitest'

import { analyzeReview, clusterReviewEvents, selectHistory } from './analysis'
import { reviewDatasetSchema } from './schema'
import { type ReviewDataset, type ReviewEvent, type ReviewRole, matchKey } from './types'

// Synthetic contract fixtures, not evidence of real-game API compatibility.
const roles: ReviewRole[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
function match(gameId = 100, createdAt = 100 * 86400000): ReviewDataset {
  const dataset: ReviewDataset = {
    serverId: 'EUW',
    gameId,
    key: matchKey({ serverId: 'EUW', gameId }),
    source: 'sgp',
    fetchedAt: createdAt + 2000000,
    adapterVersion: 1,
    gameVersion: '16.23.1',
    createdAt,
    duration: 1800,
    queueId: 420,
    mapId: 11,
    mode: 'CLASSIC',
    baselineEligible: true,
    exclusions: [],
    players: Array.from({ length: 10 }, (_, index) => ({
      puuid: `player-${index}`,
      participantId: index + 1,
      name: `Player ${index}`,
      championId: index + 1,
      teamId: index < 5 ? 100 : 200,
      role: roles[index % 5],
      win: index < 5,
      kills: 3,
      deaths: 3,
      assists: 4,
      metrics: {
        csPerMinute: 6,
        goldPerMinute: 350,
        damagePerMinute: 500,
        damageShare: 0.2,
        killParticipation: 0.5,
        deaths: 3,
        visionPerMinute: 1,
        towerDamage: 1000,
        controlSeconds: null,
        allyHealing: null,
        allyShielding: null
      }
    })),
    frames: [],
    events: [],
    capabilities: { summary: true, frames: false, events: false }
  }
  return dataset
}
function kill(id: number, time: number, x: number | null = 1000): ReviewEvent {
  return {
    id: String(id),
    timestamp: time,
    type: 'CHAMPION_KILL',
    killerId: 1,
    victimId: 6,
    assistingIds: [2],
    position: x === null ? null : { x, y: 1000 },
    teamId: null,
    name: 'CHAMPION_KILL'
  }
}
const filter = { count: 20 as const, days: 90, sameChampion: true }

describe('review evidence and historical boundaries', () => {
  it('excludes current, future, other-server, other-queue and unknown-role games', () => {
    const current = match(),
      valid = match(99, current.createdAt - 86400000)
    const region = { ...valid, serverId: 'KR' },
      queue = { ...valid, queueId: 440 }
    const future = match(101, current.createdAt + 86400000)
    expect(
      selectHistory(current, current.players[0], [current, region, queue, future, valid], filter)
    ).toEqual([valid])
    expect(selectHistory(current, { ...current.players[0], role: null }, [valid], filter)).toEqual(
      []
    )
  })
  it('requires ten valid samples per metric, preserving missing values', () => {
    const current = match()
    current.players[0].metrics.csPerMinute = 2
    const archive = Array.from({ length: 10 }, (_, i) =>
      match(i + 1, current.createdAt - (i + 1) * 86400000)
    )
    archive[0].players[0].metrics.csPerMinute = null
    const report = analyzeReview(current, archive, filter)
    expect(report.players[0].history.find((h) => h.metric === 'csPerMinute')?.count).toBe(9)
    expect(report.players[0].focus).toBeNull()
    archive[0].players[0].metrics.csPerMinute = 6
    expect(analyzeReview(current, archive, filter).players[0].focus?.metric).toBe('csPerMinute')
  })
  it('does not assign supports a farming training target', () => {
    const current = match()
    current.players[4].metrics.csPerMinute = 0.5
    const archive = Array.from({ length: 10 }, (_, i) =>
      match(i + 1, current.createdAt - (i + 1) * 86400000)
    )
    expect(analyzeReview(current, archive, filter).players[4].focus).toBeNull()
  })
  it('is deterministic and analyzes all ten players without mutating input', () => {
    const current = match(),
      original = structuredClone(current)
    const first = analyzeReview(current, [], filter)
    expect(first.players).toHaveLength(10)
    expect(first).toEqual(analyzeReview(current, [], filter))
    expect(current).toEqual(original)
  })
  it('respects spatial, adjacent-time and total-duration event boundaries', () => {
    const events = [
      kill(1, 0),
      kill(2, 15000),
      kill(3, 30000),
      kill(4, 45000),
      kill(5, 60000),
      kill(6, 75000),
      kill(7, 80000, 4001),
      kill(8, 100000, 4001)
    ]
    const groups = clusterReviewEvents(events)
    expect(groups.map((g) => g.eventIds.length)).toEqual([5, 1, 1, 1])
    expect(groups[0].recordedParticipants).toEqual([1, 6, 2])
  })
  it('labels missing-position groups as temporal adjacency only', () => {
    expect(clusterReviewEvents([kill(1, 0), kill(2, 5000, null)])[0].spatial).toBe(false)
  })
})

describe('archive import validation', () => {
  it('accepts a valid summary with nullable metrics', () => {
    expect(reviewDatasetSchema.parse(match())).toEqual(match())
  })
  it.each([
    'identity',
    'duplicate-player',
    'missing-metric',
    'availability',
    'incomplete-baseline'
  ])('rejects %s corruption before persistence', (kind) => {
    const data = match()
    if (kind === 'identity') data.gameId = 101
    if (kind === 'duplicate-player') data.players[1].participantId = 1
    if (kind === 'missing-metric') delete (data.players[0].metrics as any).visionPerMinute
    if (kind === 'availability') data.capabilities.frames = true
    if (kind === 'incomplete-baseline') data.players.pop()
    expect(reviewDatasetSchema.safeParse(data).success).toBe(false)
  })
})
