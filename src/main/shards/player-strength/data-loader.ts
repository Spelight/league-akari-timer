import { toBasicInfo } from '@shared/data-adapter/match-history/match-basic'
import type { LcuOrSgpGameDetails, LcuOrSgpGameSummary } from '@shared/data-adapter/wrapper'
import { participants, qualifies } from '@shared/player-strength/extract'
import { DAY } from '@shared/player-strength/math'
import type {
  RankSnapshot,
  RankedQueue,
  StrengthGameInput,
  StrengthModelInput,
  StrengthProgress,
  StrengthRequest
} from '@shared/player-strength/types'
import type { LeagueClientMain } from '../league-client'
import type { SgpMain } from '../sgp'
import type { StrengthCache } from './cache'

async function settle<T>(tasks: Promise<T>[]): Promise<T[]> {
  const results = await Promise.allSettled(tasks)
  const failed = results.find((r) => r.status === 'rejected')
  if (failed?.status === 'rejected') throw failed.reason
  return results.map((r) => (r as PromiseFulfilledResult<T>).value)
}
export interface StrengthSourceContext {
  leagueClient: LeagueClientMain
  sgp: SgpMain
  cache: StrengthCache
  network: <T>(task: () => Promise<T>, signal: AbortSignal) => Promise<T>
}
export class StrengthDataLoader {
  constructor(private readonly _context: StrengthSourceContext) {}
  async load(
    request: StrengthRequest,
    signal: AbortSignal,
    progress: (p: Omit<StrengthProgress, 'jobId'>) => void
  ): Promise<StrengthModelInput> {
    const { leagueClient, sgp, cache, network } = this._context
    const local = request.serverId === sgp.state.availability.sgpServerId
    if (!leagueClient.state.isConnected) throw new Error('clientDisconnected')
    const server = sgp.state.leagueServers.servers[request.serverId]
    const canSgp = !!server?.matchHistory && sgp.state.isTokenReady
    if (!local && !canSgp) throw new Error('crossRegionUnavailable')
    let source: 'lcu' | 'sgp' = canSgp ? 'sgp' : 'lcu'
    const games: StrengthGameInput[] = [],
      warnings: StrengthModelInput['warnings'] = {}
    const fetchCached = async <T>(key: string, task: () => Promise<T>) => {
      signal.throwIfAborted()
      const cached = await cache.get<T>(key)
      if (cached) return cached
      const result = await network(task, signal)
      signal.throwIfAborted()
      await cache.put(key, result, signal)
      return result
    }
    for (const queue of request.queues) {
      warnings[queue] = []
      if (!local) warnings[queue]!.push('crossRegionRanks')
      const selected: StrengthGameInput[] = [],
        seen = new Set<number>()
      let scanned = 0,
        exhausted = false
      for (let offset = 0; offset < 1000 && selected.length < request.count; offset += 50) {
        signal.throwIfAborted()
        progress({ stage: 'history', completed: scanned, total: 1000, queue })
        let summaries: LcuOrSgpGameSummary[]
        try {
          if (source === 'sgp') {
            const response = await network(
              () =>
                sgp.api.matchHistoryQuery.getMatchHistorySummaryByPlayerPuuid(request.puuid, {
                  __sgpServerId: request.serverId,
                  startIndex: offset,
                  count: 50,
                  tag: `q_${queue}`,
                  signal
                }),
              signal
            )
            summaries = response.data.games.map((data) => ({
              source: 'sgp' as const,
              gameId: data.json.gameId,
              data
            }))
          } else {
            const response = await network(
              () =>
                leagueClient.api.matchHistory.getMatchHistory(request.puuid, offset, offset + 49, {
                  signal
                }),
              signal
            )
            summaries = response.data.games.games.map((data) => ({
              source: 'lcu' as const,
              gameId: data.gameId,
              data
            }))
          }
        } catch (error) {
          signal.throwIfAborted()
          if (source === 'sgp' && local) {
            source = 'lcu'
            offset = -50
            warnings[queue]!.push('sgpFallback')
            continue
          }
          throw error
        }
        if (!summaries.length) {
          exhausted = true
          break
        }
        const fresh = summaries.filter((g) => !seen.has(g.gameId))
        if (!fresh.length) {
          exhausted = true
          break
        }
        fresh.forEach((g) => seen.add(g.gameId))
        scanned += summaries.length
        const inRange = fresh.filter((g) => {
          const b = toBasicInfo(g)
          return (
            b.queueId === queue && b.gameCreation >= request.from && b.gameCreation <= request.to
          )
        })
        const complete = await settle(
          inRange.map(async (summary) => {
            if (summary.source === 'lcu' && summary.data.participants.length < 10) {
              try {
                return await fetchCached<LcuOrSgpGameSummary>(
                  `summary:${request.serverId}:${summary.gameId}:lcu`,
                  async () => ({
                    source: 'lcu',
                    gameId: summary.gameId,
                    data: (await leagueClient.api.matchHistory.getGame(summary.gameId, { signal }))
                      .data
                  })
                )
              } catch {
                signal.throwIfAborted()
                warnings[queue]!.push('summaryFailed')
                return null
              }
            }
            return summary
          })
        )
        for (const summary of complete) {
          if (!summary) continue
          const self = participants(summary).find((p) => p.puuid === request.puuid)
          if (
            !self ||
            !qualifies({ summary }, request.puuid) ||
            (request.position && self.position !== request.position) ||
            (request.championId && self.championId !== request.championId)
          )
            continue
          selected.push({ summary })
        }
        if (
          summaries.length < 50 ||
          summaries.every((g) => toBasicInfo(g).gameCreation < request.from)
        ) {
          exhausted = true
          break
        }
      }
      if (!exhausted && scanned >= 1000 && selected.length < request.count)
        warnings[queue]!.push('scanLimit')
      const chosen = selected
        .toSorted(
          (a, b) => toBasicInfo(b.summary).gameCreation - toBasicInfo(a.summary).gameCreation
        )
        .slice(0, request.count)
      let completed = 0
      progress({ stage: 'details', completed, total: chosen.length, queue })
      await settle(
        chosen.map(async (game) => {
          // Keep the scoreboard available in the standalone tool after the client exits.
          await cache.put(
            `summary:${request.serverId}:${game.summary.gameId}:${game.summary.source}`,
            game.summary,
            signal
          )
          try {
            game.details = await fetchCached<LcuOrSgpGameDetails>(
              `timeline:${request.serverId}:${game.summary.gameId}:${source}`,
              async () => {
                if (source === 'sgp')
                  return {
                    source: 'sgp',
                    gameId: game.summary.gameId,
                    data: (
                      await sgp.api.matchHistoryQuery.getGameDetailsByGameId(game.summary.gameId, {
                        __sgpServerId: request.serverId,
                        signal
                      })
                    ).data
                  }
                return {
                  source: 'lcu',
                  gameId: game.summary.gameId,
                  data: (
                    await leagueClient.api.matchHistory.getTimeline(game.summary.gameId, { signal })
                  ).data
                }
              }
            )
          } catch {
            signal.throwIfAborted()
            if (local && source === 'sgp') {
              try {
                game.details = await fetchCached<LcuOrSgpGameDetails>(
                  `timeline:${request.serverId}:${game.summary.gameId}:lcu`,
                  async () => ({
                    source: 'lcu',
                    gameId: game.summary.gameId,
                    data: (
                      await leagueClient.api.matchHistory.getTimeline(game.summary.gameId, {
                        signal
                      })
                    ).data
                  })
                )
              } catch {
                signal.throwIfAborted()
              }
            }
            if (!game.details) warnings[queue]!.push('timelineFailed')
          } finally {
            progress({ stage: 'details', completed: ++completed, total: chosen.length, queue })
          }
        })
      )
      games.push(...chosen)
    }
    const others = new Map<string, boolean>()
    for (const game of games) {
      const recent = Math.abs(Date.now() - toBasicInfo(game.summary).gameCreation) <= 30 * DAY
      for (const p of participants(game.summary))
        if (p.puuid && p.puuid !== request.puuid)
          others.set(p.puuid, !!others.get(p.puuid) || recent)
    }
    const ranks: RankSnapshot[] = []
    let done = 0
    const queue = request.queues[0]
    progress({ stage: 'ranks', completed: 0, total: others.size, queue })
    await settle(
      [...others].map(async ([puuid, recent]) => {
        const key = `ranks:${request.serverId}:${puuid}`
        let saved = (await cache.get<RankSnapshot[]>(key)) ?? []
        if (local && recent && !saved.some((s) => Date.now() - s.sampledAt < DAY)) {
          try {
            let entries: {
              queueType: string
              tier?: string
              division?: string
              rank?: string
              isProvisional?: boolean
              provisionalGamesRemaining: number
            }[]
            let rankSource: 'lcu' | 'sgp' = 'lcu'
            try {
              entries = (
                await network(
                  () => leagueClient.api.ranked.getRankedStats(puuid, { signal }),
                  signal
                )
              ).data.queues
            } catch {
              signal.throwIfAborted()
              if (!sgp.state.isTokenReady || !sgp.state.availability.serversSupported.common)
                throw new Error('rankUnavailable')
              entries = (
                await network(
                  () => sgp.api.leaguesLedge.getRankedStatsByPuuid(puuid, { signal }),
                  signal
                )
              ).data.queues
              rankSource = 'sgp'
            }
            signal.throwIfAborted()
            const sampledAt = Date.now()
            const current: RankSnapshot[] = ([420, 440] as RankedQueue[]).map((q) => {
              const entry = entries.find(
                (e) => e.queueType === (q === 420 ? 'RANKED_SOLO_5x5' : 'RANKED_FLEX_SR')
              )
              return {
                serverId: request.serverId,
                puuid,
                queue: q,
                sampledAt,
                tier: entry?.tier ?? null,
                division: entry?.division ?? entry?.rank ?? null,
                provisional: !!entry?.isProvisional || (entry?.provisionalGamesRemaining ?? 0) > 0,
                source: rankSource
              }
            })
            saved = [...saved.filter((s) => sampledAt - s.sampledAt <= 180 * DAY), ...current]
            await cache.put(key, saved, signal)
          } catch {
            signal.throwIfAborted()
            for (const q of request.queues) warnings[q]!.push('rankFailed')
          }
        }
        ranks.push(...saved.filter((s) => request.queues.includes(s.queue)))
        progress({ stage: 'ranks', completed: ++done, total: others.size, queue })
      })
    )
    signal.throwIfAborted()
    for (const q of request.queues) warnings[q] = [...new Set(warnings[q])]
    return { request, games, ranks, now: Date.now(), warnings }
  }
}
