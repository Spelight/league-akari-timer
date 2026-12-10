import { validatePrevious } from '@shared/player-strength/model'
import {
  STRENGTH_NAMESPACE,
  type StrengthProgress,
  type StrengthReport,
  type StrengthRequest
} from '@shared/player-strength/types'
import type { Worker } from 'node:worker_threads'
import PQueue from 'p-queue'
import type { AkariIpcMain } from '../ipc'
import type { LeagueClientMain } from '../league-client'
import type { SgpMain } from '../sgp'
import type { StrengthCache } from './cache'
import { StrengthDataLoader } from './data-loader'
import createWorker from './analysis-worker?nodeWorker'

export class StrengthAnalysisController {
  private readonly _network = new PQueue({ concurrency: 2 })
  private readonly _jobs = new Map<
    number,
    { id: string; abort: AbortController; done: Promise<unknown> }
  >()
  private readonly _running = new Set<{
    id: string
    abort: AbortController
    done: Promise<unknown>
  }>()
  private _clearing = false
  private readonly _loader: StrengthDataLoader
  constructor(
    private readonly _ipc: AkariIpcMain,
    leagueClient: LeagueClientMain,
    sgp: SgpMain,
    private readonly _cache: StrengthCache
  ) {
    this._loader = new StrengthDataLoader({
      leagueClient,
      sgp,
      cache: _cache,
      network: async <T>(task: () => Promise<T>, signal: AbortSignal) => {
        return (await this._network.add(
          async () => {
            signal.throwIfAborted()
            return task()
          },
          { signal }
        )) as T
      }
    })
  }
  cancel(owner: number, id?: string) {
    const job = this._jobs.get(owner)
    if (job && (!id || job.id === id)) job.abort.abort()
  }
  cancelAll() {
    for (const job of this._running) job.abort.abort()
  }
  async analyze(owner: number, id: string, request: StrengthRequest) {
    if (this._clearing) throw new Error('cacheClearing')
    this.cancel(owner)
    const abort = new AbortController()
    const job = { id, abort, done: Promise.resolve() as Promise<unknown> }
    this._jobs.set(owner, job)
    this._running.add(job)
    const progress = (p: Omit<StrengthProgress, 'jobId'>) => {
      if (!abort.signal.aborted && this._jobs.get(owner) === job)
        this._ipc.sendEventToWebContents(owner, STRENGTH_NAMESPACE, 'progress', { ...p, jobId: id })
    }
    const task = async () => {
      const input = await this._loader.load(request, abort.signal, progress)
      abort.signal.throwIfAborted()
      progress({ stage: 'analysis', completed: 0, total: 1, queue: request.queues[0] })
      const report = await new Promise<StrengthReport>((resolve, reject) => {
        let worker: Worker
        try {
          worker = createWorker({ workerData: input })
        } catch (error) {
          reject(error)
          return
        }
        const stop = () => {
          void worker.terminate()
          reject(new Error('cancelled'))
        }
        abort.signal.addEventListener('abort', stop, { once: true })
        const clean = () => abort.signal.removeEventListener('abort', stop)
        worker.once('message', (value) => {
          clean()
          resolve(value)
          void worker.terminate()
        })
        worker.once('error', (error) => {
          clean()
          reject(error)
        })
        worker.once('exit', () => {
          clean()
          // A successful message has already settled the promise; an exit without one is a failure.
          reject(new Error('analysisFailed'))
        })
        if (abort.signal.aborted) stop()
      })
      abort.signal.throwIfAborted()
      const key = `reports:${request.serverId}:${request.puuid}`
      const previous = (await this._cache.get<StrengthReport[]>(key)) ?? []
      abort.signal.throwIfAborted()
      validatePrevious(report, previous)
      await this._cache.put(key, [report, ...previous].slice(0, 20), abort.signal)
      abort.signal.throwIfAborted()
      await this._cache.prune()
      abort.signal.throwIfAborted()
      return report
    }
    job.done = task().catch((error) => {
      if (abort.signal.aborted) throw new Error('cancelled')
      throw error
    })
    try {
      return (await job.done) as StrengthReport
    } finally {
      this._running.delete(job)
      if (this._jobs.get(owner) === job) this._jobs.delete(owner)
    }
  }
  async clear() {
    this._clearing = true
    try {
      this.cancelAll()
      await Promise.allSettled([...this._running].map((j) => j.done))
      await this._cache.clear()
    } finally {
      this._clearing = false
    }
  }
  async latest(serverId: string, puuid: string) {
    return (await this._cache.get<StrengthReport[]>(`reports:${serverId}:${puuid}`))?.[0] ?? null
  }
}
