import { mkdtemp, rm } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SgpMatchHistoryLol } from '@shared/types/sgp/match-history'
import { participants } from '@shared/player-strength/extract'
import type { StrengthRequest } from '@shared/player-strength/types'
import { StrengthCache } from './cache'
import { StrengthDataLoader, type StrengthSourceContext } from './data-loader'

const temporary: string[] = []
afterEach(async () => {
  for (const directory of temporary.splice(0)) await rm(directory, { recursive: true, force: true })
})
async function setup() {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'akari-strength-'))
  temporary.push(directory)
  const cache = new StrengthCache(directory)
  const data = JSON.parse(
    readFileSync(
      path.resolve(
        'src/shared/test-fixtures/api/snapshots/2026-05-16-tencent-hn10/sgp/match-history-query/q_420.json'
      ),
      'utf8'
    )
  ) as SgpMatchHistoryLol
  data.games[0].json.gameCreation = Date.now() - 3600000
  const self = data.games[0].json.participants[0].puuid
  const request: StrengthRequest = {
    serverId: 'TEST',
    puuid: self,
    queues: [420],
    count: 20,
    from: Date.now() - 86400000,
    to: Date.now(),
    position: null,
    championId: null
  }
  const context = {
    cache,
    network: async (task: () => Promise<unknown>, signal: AbortSignal) => {
      signal.throwIfAborted()
      return task()
    },
    leagueClient: {
      state: { isConnected: true },
      api: {
        ranked: {
          getRankedStats: vi.fn(async () => ({
            data: {
              queues: [
                {
                  queueType: 'RANKED_SOLO_5x5',
                  tier: 'GOLD',
                  division: 'IV',
                  provisionalGamesRemaining: 0
                }
              ]
            }
          }))
        },
        matchHistory: { getTimeline: vi.fn(async () => ({ data: { frames: [] } })) }
      }
    },
    sgp: {
      state: {
        isTokenReady: true,
        availability: { sgpServerId: 'TEST', serversSupported: { common: true } },
        leagueServers: {
          servers: { TEST: { matchHistory: 'configured' }, OTHER: { matchHistory: 'configured' } }
        }
      },
      api: {
        matchHistoryQuery: {
          getMatchHistorySummaryByPlayerPuuid: vi.fn(async () => ({ data })),
          getGameDetailsByGameId: vi.fn(async () => ({ data: { json: { frames: [] } } }))
        },
        leaguesLedge: { getRankedStatsByPuuid: vi.fn() }
      }
    }
  }
  return {
    cache,
    request,
    context,
    loader: new StrengthDataLoader(context as unknown as StrengthSourceContext)
  }
}
describe('strength data loading and cache isolation', () => {
  it('preserves the previous cache when cancelled during serialization', async () => {
    const { cache } = await setup()
    await cache.put('report', { current: true })
    const abort = new AbortController()
    const stale = {
      toJSON() {
        abort.abort()
        return { stale: true }
      }
    }
    await expect(cache.put('report', stale, abort.signal)).rejects.toThrow()
    expect(await cache.get('report')).toEqual({ current: true })
  })
  it('fetches nine other ranks once and reuses captured snapshots on retry', async () => {
    const { loader, request, context } = await setup()
    const result = await loader.load(request, new AbortController().signal, () => {})
    const calls = context.leagueClient.api.ranked.getRankedStats.mock.calls as unknown as string[][]
    expect(calls).toHaveLength(9)
    expect(calls.some((args) => args[0] === request.puuid)).toBe(false)
    expect(result.ranks.filter((r) => r.queue === 420)).toHaveLength(9)
    await loader.load(request, new AbortController().signal, () => {})
    expect(context.leagueClient.api.ranked.getRankedStats).toHaveBeenCalledTimes(9)
  })
  it('never performs local rank lookup for a cross-region target', async () => {
    const { loader, request, context } = await setup()
    request.serverId = 'OTHER'
    const result = await loader.load(request, new AbortController().signal, () => {})
    expect(context.leagueClient.api.ranked.getRankedStats).not.toHaveBeenCalled()
    expect(context.sgp.api.leaguesLedge.getRankedStatsByPuuid).not.toHaveBeenCalled()
    expect(result.ranks).toEqual([])
    expect(result.warnings?.[420]).toContain('crossRegionRanks')
  })
  it('does not store a late network response after cancellation', async () => {
    const { loader, request, context, cache } = await setup(),
      abort = new AbortController()
    context.sgp.api.matchHistoryQuery.getGameDetailsByGameId.mockImplementation(async () => {
      abort.abort()
      return { data: { json: { frames: [] } } }
    })
    await expect(loader.load(request, abort.signal, () => {})).rejects.toThrow()
    const gameId = (await context.sgp.api.matchHistoryQuery.getMatchHistorySummaryByPlayerPuuid())
      .data.games[0].json.gameId
    expect(await cache.get(`timeline:TEST:${gameId}:sgp`)).toBeNull()
    expect(context.leagueClient.api.ranked.getRankedStats).not.toHaveBeenCalled()
  })
  it('separates server keys and atomically clears only feature data', async () => {
    const { cache } = await setup()
    await cache.put('timeline:A:42:sgp', { server: 'A' })
    await cache.put('timeline:B:42:sgp', { server: 'B' })
    expect(await cache.get('timeline:A:42:sgp')).toEqual({ server: 'A' })
    expect(await cache.get('timeline:B:42:sgp')).toEqual({ server: 'B' })
    await cache.clear()
    expect(await cache.get('timeline:A:42:sgp')).toBeNull()
  })
  it('keeps unavailable ranks as missing instead of fabricating a rank', async () => {
    const { loader, request, context } = await setup()
    context.leagueClient.api.ranked.getRankedStats.mockRejectedValue(new Error('unavailable'))
    context.sgp.api.leaguesLedge.getRankedStatsByPuuid.mockRejectedValue(new Error('unavailable'))
    const result = await loader.load(request, new AbortController().signal, () => {})
    expect(result.ranks).toHaveLength(0)
    expect(result.warnings?.[420]).toContain('rankFailed')
    expect(participants(result.games[0].summary)).toHaveLength(10)
  })
})
