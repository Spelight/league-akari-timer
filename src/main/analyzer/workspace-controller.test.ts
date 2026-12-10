import { afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { LeagueClientMain } from '@main/shards/league-client'
import type { SgpMain } from '@main/shards/sgp'
import { StrengthCache } from '@main/shards/player-strength/cache'
import { AnalyzerWorkspaceController } from './workspace-controller'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })))
})
async function setup() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'akari-analyzer-'))
  dirs.push(dir)
  const cache = new StrengthCache(dir)
  const lookup = vi.fn().mockResolvedValue({ puuid: 'target', gameName: 'Player', tagLine: 'CN' })
  const client = {
    state: { isConnected: true },
    api: { summoner: { getSummonerAlias: lookup }, matchHistory: { getGame: vi.fn() } }
  }
  const sgp = { state: { availability: { sgpServerId: 'TEST' }, isTokenReady: false } }
  return {
    cache,
    client,
    lookup,
    controller: new AnalyzerWorkspaceController(
      client as unknown as LeagueClientMain,
      sgp as unknown as SgpMain,
      cache
    )
  }
}
describe('standalone workspace', () => {
  it('keeps saved reports isolated by server and clears only its own cache', async () => {
    const { cache, controller } = await setup()
    for (const serverId of ['TEST', 'OTHER'])
      await cache.put(`reports:${serverId}:target`, [
        {
          modelVersion: 'strength-v1.1.0',
          generatedAt: 1000,
          request: { serverId, puuid: 'target' },
          queues: [{ validCount: 1 }]
        }
      ])
    await controller.query(1, 'Player#CN')
    const list = await controller.list()
    expect(list).toHaveLength(2)
    expect(list.find((p) => p.serverId === 'TEST')?.name).toBe('Player#CN')
    expect(list.find((p) => p.serverId === 'OTHER')?.name).toBeNull()
    await cache.clear()
    expect(await controller.list()).toEqual([])
  })
  it('does not save a late player lookup after cancellation or account change', async () => {
    const { controller, lookup, cache } = await setup()
    let resolve!: (value: unknown) => void
    lookup.mockReturnValue(
      new Promise((done) => {
        resolve = done
      })
    )
    const pending = controller.query(1, 'Player#CN')
    const rejected = expect(pending).rejects.toThrow()
    controller.cancelAll()
    resolve({ puuid: 'target', gameName: 'Old', tagLine: 'CN' })
    await rejected
    expect(await cache.get('analyzer-player:TEST:target')).toBeNull()
  })
  it('reads a cached foreign-server match offline without querying the current server', async () => {
    const { controller, cache, client } = await setup()
    client.state.isConnected = false
    await cache.put('summary:OTHER:10:lcu', {
      source: 'lcu',
      gameId: 10,
      data: { participants: [], participantIdentities: [] }
    })
    expect(await controller.match(1, 'OTHER', 10)).toEqual({ gameId: 10, participants: [] })
    expect(client.api.matchHistory.getGame).not.toHaveBeenCalled()
    await expect(controller.match(1, 'OTHER', 11)).rejects.toThrow('clientDisconnected')
  })
})
