import { type HistoryFilter, type MatchReview, playerKey } from '@shared/review/types'

import type { ReviewContext } from './context'

export class ReviewReportController {
  private readonly _cache = new Map<string, { revision: number; report: MatchReview }>()
  constructor(private readonly _context: ReviewContext) {}
  async get(key: string, filter: HistoryFilter, locale: string): Promise<MatchReview> {
    const { archive, analysis } = this._context
    const ownPuuid = this._context.leagueClient.data.summoner.me?.puuid
    const server = this._context.sgp.state.availability.sgpServerId
    const cacheKey = JSON.stringify([key, filter, locale, ownPuuid, server])
    const cached = this._cache.get(cacheKey)
    if (cached && cached.revision === archive.revision) return structuredClone(cached.report)
    const dataset = await archive.get(key)
    if (!dataset) throw new Error('Archived match not found')
    const matches = await archive.related(
      dataset.serverId,
      dataset.players.map((p) => p.puuid)
    )
    const report = await analysis.analyze(dataset, matches, filter, locale)
    report.bookmarks = await archive.bookmarks(key)
    // Viewing someone else's report must not create or replace the current account's focus.
    for (const player of report.players) {
      if (
        !ownPuuid ||
        ownPuuid !== this._context.leagueClient.data.summoner.me?.puuid ||
        player.player.puuid !== ownPuuid ||
        dataset.serverId !== this._context.sgp.state.availability.sgpServerId.toUpperCase()
      )
        continue
      const focusKey = playerKey(dataset.serverId, ownPuuid)
      const previous = await archive.focus(focusKey)
      if (previous) {
        const origin =
          matches.find((m) => m.key === previous.originMatchKey) ??
          (await archive.get(previous.originMatchKey))
        const originPlayer = origin?.players.find((p) => p.puuid === ownPuuid)
        if (origin && originPlayer && origin.createdAt <= dataset.createdAt) {
          const future = [...new Map([...matches, dataset].map((m) => [m.key, m])).values()]
            .filter(
              (m) =>
                m.baselineEligible &&
                m.serverId === origin.serverId &&
                m.queueId === origin.queueId &&
                m.createdAt > origin.createdAt &&
                m.players.some(
                  (p) =>
                    p.puuid === ownPuuid &&
                    p.role === originPlayer.role &&
                    p.championId === originPlayer.championId &&
                    p.metrics[previous.metric] !== null
                )
            )
            .sort((a, b) => a.createdAt - b.createdAt || a.key.localeCompare(b.key))
            .slice(0, 5)
          previous.observations = future.map((m) => {
            const value = m.players.find((p) => p.puuid === ownPuuid)!.metrics[previous.metric]!
            return {
              matchKey: m.key,
              value,
              met:
                previous.direction === 'increase'
                  ? value >= previous.target
                  : value <= previous.target
            }
          })
          if (
            ownPuuid !== this._context.leagueClient.data.summoner.me?.puuid ||
            server !== this._context.sgp.state.availability.sgpServerId
          )
            continue
          const latestOwn = !matches.some(
            (m) => m.createdAt > dataset.createdAt && m.players.some((p) => p.puuid === ownPuuid)
          )
          if (
            previous.observations.length === 5 &&
            future.at(-1)!.createdAt < dataset.createdAt &&
            player.focus &&
            filter.sameChampion &&
            latestOwn
          ) {
            await archive.saveFocus(focusKey, player.focus)
            continue
          }
          if (JSON.stringify(previous) !== JSON.stringify(await archive.focus(focusKey)))
            await archive.saveFocus(focusKey, previous)
          player.focus = previous
        }
      } else if (
        player.focus &&
        filter.sameChampion &&
        !matches.some(
          (m) => m.createdAt > dataset.createdAt && m.players.some((p) => p.puuid === ownPuuid)
        )
      ) {
        await archive.saveFocus(focusKey, player.focus)
      }
    }
    this._cache.set(cacheKey, { revision: archive.revision, report: structuredClone(report) })
    if (this._cache.size > 10) this._cache.delete(this._cache.keys().next().value!)
    return report
  }
}
