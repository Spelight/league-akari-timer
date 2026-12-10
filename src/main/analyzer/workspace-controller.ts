import type { LeagueClientMain } from '@main/shards/league-client'
import type { SgpMain } from '@main/shards/sgp'
import type { StrengthCache } from '@main/shards/player-strength/cache'
import type { LcuOrSgpGameSummary } from '@shared/data-adapter/wrapper'
import { participants } from '@shared/player-strength/extract'
import type { AnalyzerMatch, AnalyzerPlayer } from '@shared/player-strength/workspace'

export class AnalyzerWorkspaceController {
  private readonly _queries = new Map<string, AbortController>()
  constructor(
    private readonly _client: LeagueClientMain,
    private readonly _sgp: SgpMain,
    private readonly _cache: StrengthCache
  ) {}
  cancelAll() {
    for (const query of this._queries.values()) query.abort()
    this._queries.clear()
  }
  cancelOwner(owner: number) {
    for (const [key, query] of this._queries)
      if (key.startsWith(`${owner}:`)) {
        query.abort()
        this._queries.delete(key)
      }
  }
  private async _run<T>(key: string, task: (signal: AbortSignal) => Promise<T>) {
    this._queries.get(key)?.abort()
    const query = new AbortController()
    this._queries.set(key, query)
    try {
      return await task(query.signal)
    } finally {
      if (this._queries.get(key) === query) this._queries.delete(key)
    }
  }
  list() {
    return this._cache.listReports()
  }
  query(owner: number, input: string, puuid?: string) {
    return this._run(`${owner}:query`, async (signal): Promise<AnalyzerPlayer> => {
      const serverId = this._sgp.state.availability.sgpServerId
      if (!this._client.state.isConnected || !serverId) throw new Error('clientDisconnected')
      const separator = input.lastIndexOf('#')
      if (!puuid && input && (separator <= 0 || separator === input.length - 1))
        throw new Error('invalidName')
      const summoner = puuid
        ? (await this._client.api.summoner.getSummonerByPuuid(puuid, { signal })).data
        : input
          ? await this._client.api.summoner.getSummonerAlias(
              input.slice(0, separator).trim(),
              input.slice(separator + 1).trim(),
              { signal }
            )
          : (await this._client.api.summoner.getCurrentSummoner({ signal })).data
      signal.throwIfAborted()
      if (!summoner?.puuid) throw new Error('notFound')
      const name = summoner.gameName
        ? `${summoner.gameName}${summoner.tagLine ? '#' + summoner.tagLine : ''}`
        : summoner.displayName
      const player = {
        serverId,
        puuid: summoner.puuid,
        name: name || null,
        updatedAt: Date.now(),
        games: 0
      }
      await this._cache.put(`analyzer-player:${serverId}:${player.puuid}`, { name }, signal)
      return player
    })
  }
  match(owner: number, serverId: string, gameId: number) {
    return this._run(`${owner}:match`, async (signal): Promise<AnalyzerMatch> => {
      let summary =
        (await this._cache.get<LcuOrSgpGameSummary>(`summary:${serverId}:${gameId}:sgp`)) ||
        (await this._cache.get<LcuOrSgpGameSummary>(`summary:${serverId}:${gameId}:lcu`))
      if (!summary) {
        if (!this._client.state.isConnected) throw new Error('clientDisconnected')
        if (serverId !== this._sgp.state.availability.sgpServerId)
          throw new Error('crossRegionUnavailable')
        try {
          if (
            !this._sgp.state.isTokenReady ||
            !this._sgp.state.leagueServers.servers[serverId]?.matchHistory
          )
            throw new Error('unavailable')
          summary = {
            source: 'sgp',
            gameId,
            data: (
              await this._sgp.api.matchHistoryQuery.getGameSummaryByGameId(gameId, {
                __sgpServerId: serverId,
                signal
              })
            ).data
          }
        } catch {
          signal.throwIfAborted()
          summary = {
            source: 'lcu',
            gameId,
            data: (await this._client.api.matchHistory.getGame(gameId, { signal })).data
          }
        }
        signal.throwIfAborted()
        await this._cache.put(`summary:${serverId}:${gameId}:${summary.source}`, summary, signal)
      }
      signal.throwIfAborted()
      return {
        gameId,
        participants: participants(summary).map((player) => {
          const name =
            summary!.source === 'sgp'
              ? summary!.data.json.participants.find((p) => p.participantId === player.id)
                  ?.riotIdGameName
              : summary!.data.participantIdentities.find((p) => p.participantId === player.id)
                  ?.player.gameName
          return { ...player, name: name || null }
        })
      }
    })
  }
}
