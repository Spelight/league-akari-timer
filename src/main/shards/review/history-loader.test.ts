import type { ReviewJob } from '@shared/review/types'
import { describe, expect, it, vi } from 'vitest'

import type { ReviewContext } from './context'
import { ReviewHistoryLoader } from './history-loader'

function setup() {
  const jobs = new Map<string, ReviewJob>()
  const request = vi.fn(async () => ({ data: { games: [] as any[] } }))
  const context = {
    settings: { enabled: true, cacheLimitMb: 2048 },
    leagueClient: {
      state: { auth: { rsoPlatformId: 'EUW1' } },
      data: { summoner: { me: { puuid: 'self' } }, gameflow: { phase: 'Lobby' } }
    },
    sgp: {
      state: {
        isTokenReady: true,
        availability: { sgpServerId: 'EUW', serversSupported: { matchHistory: true } }
      },
      api: {
        matchHistoryQuery: {
          getMatchHistorySummaryByPlayerPuuid: request,
          getGameDetailsByGameId: vi.fn(async () => {
            throw new Error('Detail unavailable')
          })
        }
      }
    },
    archive: {
      jobs: async () => [...jobs.values()].map((j) => ({ ...j })),
      saveJob: async (j: ReviewJob) => {
        jobs.set(j.id, { ...j })
      },
      save: vi.fn(),
      get: vi.fn(async () => null),
      usage: async () => ({ protectedBytes: 0 })
    },
    ipc: { sendEvent: vi.fn() },
    logger: { warn: vi.fn() }
  }
  const loader = new ReviewHistoryLoader(context as unknown as ReviewContext)
  return { jobs, request, context, loader }
}
describe('persistent review import lifecycle', () => {
  it('retains the summary and retry cursor when details fail', async () => {
    const { loader, request, context, jobs } = setup()
    request.mockResolvedValue({ data: { games: [{ json: { gameId: 123 } }] } })
    const job = await loader.start('EUW', 'self')
    await vi.waitFor(() => expect(jobs.get(job.id)?.status).toBe('failed'))
    expect(context.archive.save).toHaveBeenCalledOnce()
    expect(context.archive.save.mock.calls[0][0].gameId).toBe(123)
    expect(jobs.get(job.id)?.cursor).toBe(0)
    await loader.dispose()
  })
  it('does not request data during a game and resumes afterward', async () => {
    const { loader, context, request, jobs } = setup()
    context.leagueClient.data.gameflow.phase = 'InProgress'
    const job = await loader.start('EUW', 'self')
    await vi.waitFor(() => expect(jobs.get(job.id)?.status).toBe('paused'))
    expect(request).not.toHaveBeenCalled()
    context.leagueClient.data.gameflow.phase = 'Lobby'
    await loader.refresh()
    await vi.waitFor(() => expect(jobs.get(job.id)?.status).toBe('completed'))
    await loader.dispose()
  })
  it('discards a late response after account changes', async () => {
    const { loader, context, request, jobs } = setup()
    let finish!: (value: any) => void
    request.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    const job = await loader.start('EUW', 'self')
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce())
    context.leagueClient.data.summoner.me.puuid = 'another'
    finish({ data: { games: [{ json: { gameId: 123 } }] } })
    await vi.waitFor(() => expect(jobs.get(job.id)?.status).toBe('paused'))
    expect(context.archive.save).not.toHaveBeenCalled()
    await loader.dispose()
  })
  it('keeps cancellation terminal when an in-flight request later settles', async () => {
    const { loader, context, request, jobs } = setup()
    let finish!: (value: any) => void
    request.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    const job = await loader.start('EUW', 'self')
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce())
    await loader.cancel(job.id)
    finish({ data: { games: [] } })
    await loader.dispose()
    expect(jobs.get(job.id)?.status).toBe('cancelled')
    expect(context.archive.save).not.toHaveBeenCalled()
  })
  it('does not silently use the connected client for another server', async () => {
    const { loader, request } = setup()
    await expect(loader.start('KR', 'self')).rejects.toThrow('Connect to this server')
    expect(request).not.toHaveBeenCalled()
    await loader.dispose()
  })
})
