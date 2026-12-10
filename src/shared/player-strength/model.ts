import { toBasicInfo } from '../data-adapter/match-history/match-basic'
import { extractGame, participants, qualifies } from './extract'
import {
  DAY,
  WEIGHTS,
  makeRange,
  mean,
  median,
  rankOrdinal,
  trimmedMean,
  weightedQuantile
} from './math'
import {
  DIMENSIONS,
  MODEL_VERSION,
  POSITIONS,
  type StrengthBlock,
  type GameRankEvidence,
  type RankSnapshot,
  type StrengthGame,
  type StrengthGameInput,
  type StrengthModelInput,
  type StrengthQueueReport,
  type StrengthReport
} from './types'

export function selectSnapshot(snapshots: RankSnapshot[], playedAt: number, now: number) {
  const snapshot =
    snapshots
      .filter((s) => s.sampledAt <= now && Math.abs(s.sampledAt - playedAt) <= 30 * DAY)
      .toSorted(
        (a, b) =>
          Math.abs(a.sampledAt - playedAt) - Math.abs(b.sampledAt - playedAt) ||
          b.sampledAt - a.sampledAt
      )[0] ?? null
  const ordinal =
    snapshot && !snapshot.provisional ? rankOrdinal(snapshot.tier, snapshot.division) : null
  return {
    snapshot,
    ordinal,
    reliability:
      ordinal === null ? 0 : Math.abs(snapshot!.sampledAt - playedAt) <= 7 * DAY ? 1 : 0.5
  }
}
export function summarize(games: StrengthGame[]) {
  const valid = games.filter((g) => g.eligible && g.weight > 0)
  const sum = valid.reduce((s, g) => s + g.weight, 0)
  const effectiveCount = sum ? (sum * sum) / valid.reduce((s, g) => s + g.weight * g.weight, 0) : 0
  const shrink = effectiveCount / (effectiveCount + 20)
  const anchor = weightedQuantile(
    valid.map((g) => ({ value: g.anchor!, weight: g.weight })),
    0.5
  )
  const performance = trimmedMean(valid.map((g) => ({ value: g.performance!, weight: g.weight })))
  const center = anchor === null || performance === null ? null : anchor + 4 * shrink * performance
  const range =
    center === null
      ? null
      : makeRange(
          center,
          valid.map((g) => ({ value: g.anchor! + 4 * shrink * g.performance!, weight: g.weight }))
        )
  return { valid, effectiveCount, anchor, performance, range }
}
function potential(
  current: ReturnType<typeof summarize>,
  selectedPosition: StrengthModelInput['request']['position']
): StrengthQueueReport['potential'] {
  const position =
    selectedPosition ??
    POSITIONS.toSorted(
      (a, b) =>
        current.valid.filter((g) => g.position === b).length -
        current.valid.filter((g) => g.position === a).length
    )[0]
  const valid = current.valid
    .filter((g) => g.position === position)
    .toSorted((a, b) => a.playedAt - b.playedAt || a.gameId - b.gameId)
  const empty = { position, range: null, blocks: [], count: valid.length }
  if (!valid.length) return { status: 'unavailable', ...empty }
  const positionResult = summarize(valid)
  const positionRange = positionResult.range!
  const shrink = positionResult.effectiveCount / (positionResult.effectiveCount + 20)
  // Use smaller independent blocks for short samples; a single match still gets a reference.
  const blockSize = Math.min(10, Math.max(1, Math.floor(valid.length / 5)))
  const blocks: StrengthBlock[] = []
  for (let i = valid.length % blockSize; i < valid.length; i += blockSize) {
    const block = valid.slice(i, i + blockSize),
      result = summarize(block)
    // Use the full position sample for shrinkage; short blocks must not get a different scale.
    const center = result.anchor! + 4 * shrink * result.performance!
    blocks.push({
      gameIds: block.map((g) => g.gameId),
      from: block[0].playedAt,
      to: block.at(-1)!.playedAt,
      center
    })
  }
  const ranked = blocks.toSorted((a, b) => b.center - a.center || b.to - a.to)
  if (ranked.length === 1) return { status: 'provisional', ...empty, range: positionRange, blocks }
  if (ranked[1].center < positionRange.center + 1)
    return { status: 'not-demonstrated', ...empty, range: positionRange, blocks }
  return {
    status: 'supported',
    position,
    range: makeRange(
      ranked[1].center,
      ranked.slice(0, 2).map((b) => ({ value: b.center, weight: 1 }))
    ),
    blocks: ranked.slice(0, 2),
    count: valid.length
  }
}
export function analyzeStrength(input: StrengthModelInput): StrengthReport {
  const { request, now } = input
  const unique = new Map<number, StrengthGameInput>()
  for (const game of input.games) {
    const previous = unique.get(game.summary.gameId)
    if (!previous || game.summary.source === 'sgp') unique.set(game.summary.gameId, game)
  }
  const queues = request.queues.map((queue) => {
    const selected = [...unique.values()]
      .filter((g) => {
        const b = toBasicInfo(g.summary),
          self = participants(g.summary).find((p) => p.puuid === request.puuid)
        return (
          self &&
          b.queueId === queue &&
          b.gameCreation >= request.from &&
          b.gameCreation <= request.to &&
          qualifies(g, request.puuid) &&
          (!request.position || self.position === request.position) &&
          (!request.championId || self.championId === request.championId)
        )
      })
      .toSorted(
        (a, b) =>
          toBasicInfo(b.summary).gameCreation - toBasicInfo(a.summary).gameCreation ||
          b.summary.gameId - a.summary.gameId
      )
      .slice(0, request.count)
    const games: StrengthGame[] = selected.map((g) => {
      const e = extractGame(g, request.puuid)
      const ranks: GameRankEvidence[] = e.all
        .filter((p) => p.puuid !== request.puuid)
        .map((p) => ({
          puuid: p.puuid,
          teamId: p.teamId,
          position: p.position,
          championId: p.championId,
          ...selectSnapshot(
            input.ranks.filter(
              (r) => r.serverId === request.serverId && r.puuid === p.puuid && r.queue === queue
            ),
            e.basic.gameCreation,
            now
          )
        }))
      const enemy = ranks.filter((r) => r.teamId !== e.self.teamId && r.ordinal !== null)
      const ally = ranks.filter((r) => r.teamId === e.self.teamId && r.ordinal !== null)
      const rankCount = enemy.length + ally.length
      const enemyRank = median(enemy.map((r) => r.ordinal!)),
        allyRank = median(ally.map((r) => r.ordinal!))
      const laneRank = ranks.find((r) => r.puuid === e.opponent?.puuid)?.ordinal ?? null
      const anchored = rankCount >= 6 && enemy.length >= 3 && ally.length >= 2
      const anchor = anchored
        ? laneRank === null
          ? (enemyRank! + allyRank!) / 2
          : laneRank * 0.5 + enemyRank! * 0.25 + allyRank! * 0.25
        : null
      const rankReliability =
        mean(ranks.filter((r) => r.ordinal !== null).map((r) => r.reliability)) ?? 0
      const reasons: string[] = []
      if (!e.opponent) reasons.push('position')
      if (e.coverage < 0.6) reasons.push('metrics')
      if (!anchored) reasons.push('ranks')
      if (g.summary.source === 'lcu') reasons.push('lcu')
      if (!g.details) reasons.push('timeline')
      if (rankReliability > 0 && rankReliability < 1) reasons.push('datedRanks')
      if (anchored && laneRank === null) reasons.push('opponentRank')
      const eligible =
        !!e.opponent && e.coverage >= 0.6 && anchor !== null && e.performance !== null
      const weight = eligible
        ? Math.pow(0.5, Math.max(0, now - e.basic.gameCreation) / (30 * DAY)) *
          e.coverage *
          rankReliability *
          (rankCount / 9) *
          (laneRank === null ? 0.75 : 1)
        : 0
      return {
        teamId: e.self.teamId,
        gameId: g.summary.gameId,
        serverId: request.serverId,
        queue,
        playedAt: e.basic.gameCreation,
        duration: e.basic.gameDuration,
        patch: e.basic.gameVersion,
        source: g.summary.source,
        position: e.self.position,
        championId: e.self.championId,
        win: e.self.win,
        kda: [e.self.kills, e.self.deaths, e.self.assists],
        opponentChampionId: e.opponent?.championId ?? null,
        metrics: e.metrics,
        dimensions: e.dimensions,
        coverage: e.coverage,
        performance: e.performance,
        anchor,
        enemyRank,
        allyRank,
        rankCount,
        ranks,
        weight,
        eligible,
        reasons
      }
    })
    const result = summarize(games)
    const dimensions = Object.fromEntries(
      DIMENSIONS.map((d) => {
        const values = games
          .filter((g) => g.dimensions[d].score !== null)
          .map((g) => ({
            value: g.dimensions[d].score!,
            weight: Math.pow(0.5, Math.max(0, now - g.playedAt) / (30 * DAY))
          }))
        const impacts = games
          .filter((g) => g.position && g.dimensions[d].score !== null && g.coverage > 0)
          .map((g) => ({
            value:
              (g.dimensions[d].score! * WEIGHTS[g.position!][d] * g.dimensions[d].coverage) /
              g.coverage,
            weight: Math.pow(0.5, Math.max(0, now - g.playedAt) / (30 * DAY))
          }))
        return [
          d,
          { score: trimmedMean(values), impact: trimmedMean(impacts), count: values.length }
        ]
      })
    ) as StrengthQueueReport['dimensions']
    return {
      queue,
      games,
      selectedCount: games.length,
      validCount: result.valid.length,
      effectiveCount: result.effectiveCount,
      timelineCount: games.filter((g) => !g.reasons.includes('timeline')).length,
      wins: games.filter((g) => g.win).length,
      coverage: mean(games.map((g) => g.coverage)) ?? 0,
      anchor: result.anchor,
      performance: result.performance,
      range: result.range,
      saturated: (result.performance ?? 0) >= 0.8,
      dimensions,
      potential: potential(result, request.position),
      validation: null,
      warnings: input.warnings?.[queue] ?? []
    }
  })
  return { modelVersion: MODEL_VERSION, generatedAt: now, request, queues }
}

/** Reuse saved v1 evidence without refetching ranks or overwriting the historical report. */
export function refreshStrengthReport(report: StrengthReport): StrengthReport {
  if (report.modelVersion !== 'strength-v1.0.0') return report
  return {
    ...report,
    modelVersion: MODEL_VERSION,
    queues: report.queues.map((queue) => {
      const result = summarize(queue.games)
      return {
        ...queue,
        range: result.range,
        saturated: (result.performance ?? 0) >= 0.8,
        potential: potential(result, report.request.position),
        validation: null
      }
    })
  }
}

export function validatePrevious(report: StrengthReport, previous: StrengthReport[]) {
  for (const queue of report.queues) {
    const before = previous
      .toReversed()
      .find(
        (p) =>
          p.modelVersion === report.modelVersion &&
          p.generatedAt < report.generatedAt &&
          p.request.serverId === report.request.serverId &&
          p.request.puuid === report.request.puuid &&
          p.request.position === report.request.position &&
          p.request.championId === report.request.championId &&
          p.queues.some((q) => q.queue === queue.queue && q.range)
      )
    const original = before?.queues.find((q) => q.queue === queue.queue)?.range
    if (!before || !original) continue
    const known = new Set(before.queues.flatMap((q) => q.games.map((g) => g.gameId)))
    const after = queue.games.filter(
      (g) => g.eligible && g.playedAt > before.generatedAt && !known.has(g.gameId)
    )
    queue.validation = {
      generatedAt: before.generatedAt,
      nextGames: after.length,
      originalRange: original,
      observedRange: summarize(after).range
    }
  }
  return report
}
