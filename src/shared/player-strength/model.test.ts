import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Game, GameTimeline } from '../types/league-client/match-history'
import type { SgpMatchHistoryLol } from '../types/sgp/match-history'
import { extractGame, participants, qualifies } from './extract'
import { DAY, contrast, median } from './math'
import {
  analyzeStrength,
  refreshStrengthReport,
  selectSnapshot,
  summarize,
  validatePrevious
} from './model'
import {
  MODEL_VERSION,
  POSITIONS,
  type RankSnapshot,
  type RankedQueue,
  type StrengthBlock,
  type StrengthGameInput,
  type StrengthModelInput
} from './types'

const fixtureRoot = resolve('src/shared/test-fixtures/api/snapshots/2026-05-16-tencent-hn10')
function fixture(queue: RankedQueue = 420): StrengthGameInput {
  const sgp = JSON.parse(
    readFileSync(resolve(fixtureRoot, `sgp/match-history-query/q_${queue}.json`), 'utf8')
  ) as SgpMatchHistoryLol
  const timeline = JSON.parse(
    readFileSync(resolve(fixtureRoot, `lcu/match-history/timelines/q_${queue}.json`), 'utf8')
  ) as GameTimeline
  return {
    summary: { source: 'sgp', gameId: sgp.games[0].json.gameId, data: sgp.games[0] },
    details: { source: 'lcu', gameId: sgp.games[0].json.gameId, data: timeline }
  }
}
const now = Date.UTC(2026, 11, 10)
/** Synthetic repetitions and rank labels test behavior, not predictive accuracy. */
function synthetic(count = 20, queue: RankedQueue = 420, roleIndex = 0): StrengthModelInput {
  const games = Array.from({ length: count }, (_, i) => {
    const game = fixture(queue)
    if (game.summary.source !== 'sgp') throw new Error('fixture')
    game.summary.gameId = queue * 10000 + i
    game.summary.data.json.gameId = game.summary.gameId
    game.summary.data.json.gameCreation = now - (i + 1) * 2 * 3600000
    game.summary.data.json.participants[roleIndex].puuid = 'subject'
    return game
  })
  const ranks: RankSnapshot[] = participants((games[0] ?? fixture(queue)).summary)
    .filter((p) => p.puuid !== 'subject')
    .map((p) => ({
      serverId: 'TEST',
      puuid: p.puuid,
      queue,
      sampledAt: now,
      tier: 'GOLD',
      division: 'IV',
      provisional: false,
      source: 'lcu'
    }))
  return {
    request: {
      serverId: 'TEST',
      puuid: 'subject',
      queues: [queue],
      count: 200,
      from: now - 90 * DAY,
      to: now,
      position: null,
      championId: null
    },
    games,
    ranks,
    now
  }
}

describe('real ranked response extraction', () => {
  it.each([420, 440] as const)(
    'pairs five positions and uses actual timestamped observations in queue %s',
    (queue) => {
      const game = fixture(queue)
      for (const role of POSITIONS) {
        const player = participants(game.summary).find((p) => p.position === role)!
        const result = extractGame(game, player.puuid)
        expect(result.opponent?.position).toBe(role)
        expect(result.coverage).toBeGreaterThan(0.8)
        const gold = result.metrics.find((m) => m.key === 'totalGold15')!
        expect(Math.abs(gold.sampledAt! - 900000)).toBeLessThan(30000)
        expect(gold.self).toBeGreaterThan(0)
        expect(result.metrics.find((m) => m.key === 'soloKills')?.status).toBe(
          role === 'UTILITY' || role === 'JUNGLE' ? 'not-applicable' : 'available'
        )
      }
    }
  )
  it('does not guess the conflicting top/jungle position present in the LCU fixture', () => {
    const data = JSON.parse(
      readFileSync(resolve(fixtureRoot, 'lcu/match-history/games/q_420.json'), 'utf8')
    ) as Game
    const game = { ...fixture(), summary: { source: 'lcu' as const, gameId: data.gameId, data } }
    const self = participants(game.summary).find((p) => p.position === 'TOP')!
    expect(extractGame(game, self.puuid).opponent).toBeNull()
  })
  it('does not invent a fifteen-minute frame across a gap', () => {
    const game = fixture()
    if (game.details?.source === 'lcu')
      game.details.data.frames = game.details.data.frames.filter(
        (f) => Math.abs(f.timestamp - 900000) > 30000
      )
    const result = extractGame(game, participants(game.summary)[0].puuid)
    expect(result.metrics.find((m) => m.key === 'totalGold15')).toMatchObject({
      self: null,
      opponent: null,
      status: 'missing'
    })
  })
})
describe('model invariants', () => {
  it('does not reward a carried win or penalize a loss independently of performance', () => {
    const input = synthetic(30, 420, 4)
    for (const game of input.games) {
      if (game.summary.source !== 'sgp') continue
      const p = game.summary.data.json.participants[4]
      Object.assign(p, {
        win: true,
        kills: 0,
        assists: 0,
        visionScore: 0,
        wardsKilled: 0,
        detectorWardsPlaced: 0,
        deaths: 20,
        totalTimeSpentDead: 900,
        totalDamageDealtToChampions: 0,
        damageDealtToTurrets: 0
      })
    }
    const won = analyzeStrength(input).queues[0]
    expect(won.performance).toBeLessThan(0)
    expect(won.range!.center).toBeLessThan(won.anchor!)
    for (const game of input.games)
      if (game.summary.source === 'sgp') game.summary.data.json.participants[4].win = false
    const lost = analyzeStrength(input).queues[0]
    expect(lost.range).toEqual(won.range)
    expect(lost.performance).toBe(won.performance)
    expect(lost.wins).toBe(0)
  })
  it('recognizes strong individual play in losses without exceeding one tier of correction', () => {
    const input = synthetic(50, 420, 4)
    for (const game of input.games) {
      if (game.summary.source !== 'sgp') continue
      Object.assign(game.summary.data.json.participants[4], {
        win: false,
        kills: 10,
        assists: 50,
        visionScore: 200,
        wardsKilled: 30,
        detectorWardsPlaced: 30,
        deaths: 0,
        totalTimeSpentDead: 0,
        totalDamageDealtToChampions: 80000,
        damageDealtToTurrets: 10000
      })
    }
    const report = analyzeStrength(input).queues[0]
    expect(report.wins).toBe(0)
    expect(report.performance).toBeGreaterThan(0)
    expect(report.range!.center).toBeGreaterThan(report.anchor!)
    expect(report.range!.center - report.anchor!).toBeLessThanOrEqual(4)
  })
  it('resists a single extreme match and caps sustained dominance', () => {
    const games = analyzeStrength(synthetic(50)).queues[0].games.map((g) => ({
      ...g,
      performance: 0,
      anchor: 12,
      weight: 1
    }))
    const baseline = summarize(games).range
    games[0].performance = 1
    expect(summarize(games).range!.center).toBe(baseline!.center)
    games.forEach((g) => {
      g.performance = 1
    })
    const sustained = summarize(games)
    expect(sustained.range!.center).toBeGreaterThan(12)
    expect(sustained.range!.center).toBeLessThanOrEqual(16)
  })
  it('uses both central ranks for an even-sized team sample', () => {
    expect(median([0, 0, 28, 28])).toBe(14)
    expect(median([5, 3, 4])).toBe(4)
    expect(median([])).toBeNull()
  })
  it('bounds relative comparisons and distinguishes missing from a real zero', () => {
    expect(contrast(null, 3)).toBeNull()
    expect(contrast(0, 0)).toBe(0)
    expect(contrast(100, 0)).toBe(1)
    expect(contrast(10, 1, true)).toBe(-1)
  })
  it.each([1, 2, 7, 19, 49])(
    'calculates recent and potential ranges with %i eligible games',
    (count) => {
      const report = analyzeStrength(synthetic(count)).queues[0]
      expect(report.validCount).toBe(count)
      expect(report.range).not.toBeNull()
      expect(report.potential.range).not.toBeNull()
      expect(report.potential.status).toBe(count === 1 ? 'provisional' : 'not-demonstrated')
      const ids = report.potential.blocks.flatMap((b) => b.gameIds)
      expect(new Set(ids).size).toBe(ids.length)
      expect(
        report.potential.blocks.every((b) => b.gameIds.length >= 1 && b.gameIds.length <= 10)
      ).toBe(true)
    }
  )
  it('does not invent a range without games or usable rank evidence', () => {
    const empty = analyzeStrength(synthetic(0)).queues[0]
    expect(empty.range).toBeNull()
    expect(empty.potential.status).toBe('unavailable')
    const noRanks = synthetic(1)
    noRanks.ranks = []
    const report = analyzeStrength(noRanks).queues[0]
    expect(report.range).toBeNull()
    expect(report.games[0].reasons).toContain('ranks')
  })
  it('recalculates saved reports without changing evidence or historical snapshots', () => {
    const expected = analyzeStrength(synthetic(14))
    const saved = structuredClone(expected)
    saved.modelVersion = 'strength-v1.0.0'
    saved.queues[0].range = null
    Object.assign(saved.queues[0].potential, { status: 'insufficient', range: null, blocks: [] })
    const original = structuredClone(saved)
    const refreshed = refreshStrengthReport(saved)
    expect(refreshed).toEqual(expected)
    expect(refreshed.modelVersion).toBe(MODEL_VERSION)
    expect(saved).toEqual(original)
    expect(refreshStrengthReport(expected)).toEqual(expected)
  })
  it('removes duplicate games before calculating and returns deterministic ranges', () => {
    const input = synthetic()
    input.games.push(structuredClone(input.games[0]))
    const report = analyzeStrength(input).queues[0]
    expect(report.selectedCount).toBe(20)
    expect(report.validCount).toBe(20)
    expect(report.range).not.toBeNull()
    expect(report.range!.upper - report.range!.lower).toBeGreaterThanOrEqual(4)
    expect(analyzeStrength(input)).toEqual(analyzeStrength(input))
  })
  it('excludes the subject’s own rank while accounting for teammates', () => {
    const input = synthetic(),
      baseline = analyzeStrength(input)
    input.ranks.push({ ...input.ranks[0], puuid: 'subject', tier: 'CHALLENGER', division: 'I' })
    expect(analyzeStrength(input)).toEqual(baseline)
    const allied = new Set(
      participants(input.games[0].summary)
        .filter((p) => p.teamId === 100 && p.puuid !== 'subject')
        .map((p) => p.puuid)
    )
    input.ranks = input.ranks.map((r) => (allied.has(r.puuid) ? { ...r, tier: 'EMERALD' } : r))
    expect(analyzeStrength(input).queues[0].anchor).toBe(14)
  })
  it('never reuses ranks from a different server or queue, or provisional ranks', () => {
    for (const mutate of [
      (r: RankSnapshot) => ({ ...r, serverId: 'OTHER' }),
      (r: RankSnapshot) => ({ ...r, queue: 440 as const }),
      (r: RankSnapshot) => ({ ...r, provisional: true }),
      (r: RankSnapshot) => ({ ...r, tier: null })
    ]) {
      const input = synthetic()
      input.ranks = input.ranks.map(mutate)
      expect(analyzeStrength(input).queues[0].validCount).toBe(0)
    }
  })
  it('requires ranks on both teams and discounts missing opponent rank', () => {
    const input = synthetic(),
      all = participants(input.games[0].summary),
      enemy = all.find((p) => p.teamId !== 100 && p.position === 'TOP')!
    input.ranks = input.ranks.filter((r) => r.puuid !== enemy.puuid)
    const row = analyzeStrength(input).queues[0].games[0]
    expect(row.eligible).toBe(true)
    expect(row.reasons).toContain('opponentRank')
    input.ranks = input.ranks.filter((r) => all.find((p) => p.puuid === r.puuid)?.teamId === 200)
    expect(analyzeStrength(input).queues[0].range).toBeNull()
  })
  it('preserves dated rank provenance and rejects future or >30-day snapshots', () => {
    const r = synthetic().ranks[0]
    expect(selectSnapshot([r], now - 8 * DAY, now).reliability).toBe(0.5)
    expect(selectSnapshot([r], now - 31 * DAY, now).ordinal).toBeNull()
    expect(selectSnapshot([{ ...r, sampledAt: now + 1 }], now, now).ordinal).toBeNull()
  })
  it('does not score support CS or solo kills', () => {
    const input = synthetic(20, 420, 4),
      before = analyzeStrength(input)
    for (const game of input.games) {
      if (game.summary.source === 'sgp')
        game.summary.data.json.participants[4].challenges!.soloKills = 99
      if (game.details?.source === 'lcu')
        for (const frame of game.details.data.frames) frame.participantFrames[5].minionsKilled = 999
    }
    const after = analyzeStrength(input)
    expect(after.queues[0].range).toEqual(before.queues[0].range)
    expect(after.queues[0].performance).toEqual(before.queues[0].performance)
  })
  it('does not turn a missing vision field into a negative comparison', () => {
    const game = fixture()
    if (game.summary.source === 'sgp')
      delete (
        game.summary.data.json.participants[0] as Partial<
          (typeof game.summary.data.json.participants)[0]
        >
      ).visionScore
    const metric = extractGame(game, participants(game.summary)[0].puuid).metrics.find(
      (m) => m.key === 'vision'
    )!
    expect(metric).toMatchObject({ self: null, score: null, status: 'missing' })
  })
  it('excludes remakes and short matches, keeps ordinary surrender', () => {
    const game = fixture()
    if (game.summary.source !== 'sgp') return
    const player = game.summary.data.json.participants[0]
    player.gameEndedInSurrender = true
    expect(qualifies(game, player.puuid)).toBe(true)
    player.gameEndedInEarlySurrender = true
    expect(qualifies(game, player.puuid)).toBe(false)
    player.gameEndedInEarlySurrender = false
    game.summary.data.json.gameDuration = 599
    expect(qualifies(game, player.puuid)).toBe(false)
  })
  it('recounts after queue, champion and role filtering', () => {
    const input = synthetic()
    input.request.position = 'UTILITY'
    expect(analyzeStrength(input).queues[0].selectedCount).toBe(0)
    input.request.position = null
    input.request.championId = 99999
    expect(analyzeStrength(input).queues[0].selectedCount).toBe(0)
    input.request.championId = null
    input.request.queues = [440]
    expect(analyzeStrength(input).queues[0].selectedCount).toBe(0)
  })
  it('requires repeated independent higher blocks for potential', () => {
    const input = synthetic(50)
    const snapshots = input.ranks
    const setBlocks = (higherBlocks: number) => {
      input.ranks = input.games.flatMap((game, i) =>
        snapshots.map((r) => ({
          ...r,
          sampledAt: game.summary.source === 'sgp' ? game.summary.data.json.gameCreation : 0,
          tier: i < higherBlocks * 10 ? 'EMERALD' : 'GOLD'
        }))
      )
      return analyzeStrength(input).queues[0].potential
    }
    expect(setBlocks(1).status).toBe('not-demonstrated')
    const potential = setBlocks(2)
    expect(potential.status).toBe('supported')
    expect(potential.blocks).toHaveLength(2)
    expect(new Set(potential.blocks.flatMap((b: StrengthBlock) => b.gameIds)).size).toBe(20)
    expect(analyzeStrength(synthetic(49)).queues[0].potential.range).not.toBeNull()
  })
  it('checks only genuinely new later games against an archived report', () => {
    const input = synthetic(),
      before = analyzeStrength(input)
    const later = synthetic(1)
    later.now += 3 * DAY
    later.request.to = later.now
    for (const game of later.games)
      if (game.summary.source === 'sgp') {
        game.summary.gameId += 1000
        game.summary.data.json.gameId = game.summary.gameId
        game.summary.data.json.gameCreation += 3 * DAY
      }
    const result = validatePrevious(analyzeStrength(later), [before]).queues[0].validation
    expect(result?.nextGames).toBe(1)
    expect(result?.observedRange).not.toBeNull()
  })
})
