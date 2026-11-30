import type { LcuOrSgpGameSummary } from '@shared/data-adapter/wrapper'
import { type ArchiveInput, REVIEW_NAMESPACE, type ReviewJob, matchKey } from '@shared/review/types'
import { randomUUID } from 'node:crypto'
import PQueue from 'p-queue'

import type { ReviewContext } from './context'

/** Persistent, bounded imports. Account changes invalidate responses before they are archived. */
export class ReviewHistoryLoader {
  private readonly _network = new PQueue({ concurrency: 2 })
  private readonly _running = new Map<string, AbortController>()
  private readonly _cancelled = new Set<string>()
  private readonly _drains = new Set<Promise<void>>()
  private _disposed = false
  constructor(
    private readonly _context: ReviewContext,
    private readonly _onCompleted?: (key: string) => Promise<unknown>
  ) {}

  private _scope() {
    const { leagueClient, sgp } = this._context
    return JSON.stringify([
      sgp.state.availability.sgpServerId,
      leagueClient.data.summoner.me?.puuid,
      leagueClient.state.auth?.rsoPlatformId
    ])
  }
  private _blocked() {
    return (
      !this._context.settings.enabled ||
      this._context.leagueClient.data.gameflow.phase === 'InProgress' ||
      !this._context.leagueClient.state.auth
    )
  }
  private async _save(job: ReviewJob) {
    if (this._cancelled.has(job.id)) job.status = 'cancelled'
    await this._context.archive.saveJob({ ...job })
    this._context.ipc.sendEvent(REVIEW_NAMESPACE, 'archive-changed')
  }
  private _source(serverId: string): 'sgp' | 'lcu' {
    const { sgp } = this._context
    const availability = sgp.state.availability
    // Automatic imports are restricted to the connected region. Explicit cross-region browsing
    // can still archive an already obtained response without guessing backend interoperability.
    if (serverId.toUpperCase() !== availability.sgpServerId.toUpperCase())
      throw new Error('Connect to this server to import its history')
    return sgp.state.isTokenReady && availability.serversSupported.matchHistory ? 'sgp' : 'lcu'
  }
  async start(serverId: string, puuid: string, startIndex = 0, count = 100, incremental = false) {
    const existing = (await this._context.archive.jobs()).find(
      (j) =>
        j.serverId === serverId.toUpperCase() &&
        j.puuid === puuid &&
        ['queued', 'running', 'paused'].includes(j.status)
    )
    if (existing) return existing
    const job: ReviewJob = {
      id: randomUUID(),
      serverId: serverId.toUpperCase(),
      puuid,
      source: this._source(serverId),
      status: 'queued',
      cursor: startIndex,
      requested: Math.min(100, Math.max(1, count)),
      loaded: 0,
      detailsLoaded: 0,
      error: null,
      incremental
    }
    await this._save(job)
    this._schedule(job)
    return job
  }
  async cancel(id: string) {
    this._cancelled.add(id)
    this._running.get(id)?.abort()
    const job = (await this._context.archive.jobs()).find((j) => j.id === id)
    if (job) {
      job.status = 'cancelled'
      await this._save(job)
    }
  }
  async resume(id: string) {
    const job = (await this._context.archive.jobs()).find((j) => j.id === id)
    if (!job || this._running.has(id)) return
    this._cancelled.delete(id)
    job.status = 'queued'
    job.error = null
    await this._save(job)
    this._schedule(job)
  }
  async refresh() {
    if (this._disposed) return
    if (this._blocked()) {
      for (const controller of this._running.values()) controller.abort()
      return
    }
    for (const job of await this._context.archive.jobs()) {
      if (
        ['queued', 'running', 'paused'].includes(job.status) &&
        job.serverId === this._context.sgp.state.availability.sgpServerId.toUpperCase()
      )
        this._schedule(job)
    }
  }
  private _schedule(job: ReviewJob) {
    const task = this._run(job).catch((error) => {
      this._context.logger.warn('Review import could not persist its progress', error)
    })
    this._drains.add(task)
    void task.finally(() => this._drains.delete(task))
  }
  private async _request<T>(
    controller: AbortController,
    scope: string,
    request: (signal: AbortSignal) => Promise<T>
  ): Promise<T> {
    const check = () => {
      if (controller.signal.aborted || this._disposed || this._blocked() || scope !== this._scope())
        throw new Error('Import paused')
    }
    check()
    const result = await this._network.add(
      async () => {
        check()
        const response = await request(
          AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
        )
        check()
        return response
      },
      { signal: controller.signal }
    )
    check()
    return result as T
  }
  private async _run(job: ReviewJob) {
    if (this._running.has(job.id) || this._disposed) return
    const controller = new AbortController(),
      scope = this._scope()
    this._running.set(job.id, controller)
    try {
      if (this._blocked()) {
        job.status = 'paused'
        await this._save(job)
        return
      }
      job.source = this._source(job.serverId)
      job.status = 'running'
      await this._save(job)
      const { archive, settings, sgp, leagueClient } = this._context
      let reachedKnown = false
      let latestKey: string | null = null
      while (job.loaded < job.requested && !reachedKnown) {
        const count = Math.min(20, job.requested - job.loaded)
        let games: LcuOrSgpGameSummary[]
        if (job.source === 'sgp') {
          const { data } = await this._request(controller, scope, (signal) =>
            sgp.api.matchHistoryQuery.getMatchHistorySummaryByPlayerPuuid(job.puuid, {
              startIndex: job.cursor,
              count,
              __sgpServerId: job.serverId,
              signal
            })
          )
          games = data.games.map((data) => ({ source: 'sgp', gameId: data.json.gameId, data }))
        } else {
          const { data } = await this._request(controller, scope, (signal) =>
            leagueClient.api.matchHistory.getMatchHistory(
              job.puuid,
              job.cursor,
              job.cursor + count - 1,
              { signal }
            )
          )
          games = data.games.games.map((data) => ({ source: 'lcu', gameId: data.gameId, data }))
        }
        if (!games.length) break
        for (const summary of games) {
          if (controller.signal.aborted || scope !== this._scope() || this._blocked())
            throw new Error('Import paused')
          const input: ArchiveInput = { serverId: job.serverId, gameId: summary.gameId, summary }
          const cached = await archive.get(matchKey(input))
          latestKey ??= matchKey(input)
          if (job.incremental && cached?.capabilities.frames) {
            reachedKnown = true
            break
          }
          if (job.loaded < 20 && !cached?.capabilities.frames) {
            // Keep the summary even if the detail endpoint fails. The unchanged cursor allows retry.
            await archive.save(
              input,
              settings.cacheLimitMb * 1024 * 1024,
              () =>
                !controller.signal.aborted &&
                !this._disposed &&
                !this._blocked() &&
                scope === this._scope()
            )
            const usage = await archive.usage()
            if (usage.protectedBytes >= settings.cacheLimitMb * 1024 * 1024)
              throw new Error('Pinned data fills the cache; increase its limit or unpin matches')
            if (job.source === 'sgp') {
              const { data } = await this._request(controller, scope, (signal) =>
                sgp.api.matchHistoryQuery.getGameDetailsByGameId(summary.gameId, {
                  __sgpServerId: job.serverId,
                  signal
                })
              )
              input.details = { source: 'sgp', gameId: summary.gameId, data }
            } else {
              const { data } = await this._request(controller, scope, (signal) =>
                leagueClient.api.matchHistory.getTimeline(summary.gameId, { signal })
              )
              input.details = { source: 'lcu', gameId: summary.gameId, data }
            }
          }
          if (controller.signal.aborted || scope !== this._scope()) throw new Error('Import paused')
          await archive.save(
            input,
            settings.cacheLimitMb * 1024 * 1024,
            () =>
              !controller.signal.aborted &&
              !this._disposed &&
              !this._blocked() &&
              scope === this._scope()
          )
          job.loaded++
          job.cursor++
          if (input.details) job.detailsLoaded++
          await this._save(job)
        }
        if (games.length < count) break
      }
      job.status = 'completed'
      job.error = null
      await this._save(job)
      if (
        latestKey &&
        !controller.signal.aborted &&
        scope === this._scope() &&
        job.puuid === leagueClient.data.summoner.me?.puuid
      )
        await this._onCompleted?.(latestKey)
    } catch (error) {
      const persisted = (await this._context.archive.jobs()).find((j) => j.id === job.id)
      job.status =
        persisted?.status === 'cancelled'
          ? 'cancelled'
          : controller.signal.aborted || this._blocked() || scope !== this._scope()
            ? 'paused'
            : 'failed'
      job.error =
        job.status === 'failed'
          ? error instanceof Error
            ? error.message
            : 'History import failed'
          : null
      await this._save(job)
    } finally {
      this._running.delete(job.id)
    }
  }
  async dispose() {
    this._disposed = true
    for (const controller of this._running.values()) controller.abort()
    await Promise.allSettled(this._drains)
  }
}
