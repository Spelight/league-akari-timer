import type { ArchiveInput, HistoryFilter, MatchReview, ReviewDataset } from '@shared/review/types'
import type { Worker } from 'node:worker_threads'

import createWorker from './review-worker?nodeWorker'

export class ReviewAnalysisController {
  private _worker: Worker | null = null
  private _nextId = 0
  private _pending = new Map<
    number,
    {
      resolve: (value: any) => void
      reject: (error: Error) => void
      timer: ReturnType<typeof setTimeout>
    }
  >()

  normalize(input: ArchiveInput): Promise<ReviewDataset> {
    return this._call('normalize', { input, fetchedAt: Date.now() })
  }
  analyze(
    dataset: ReviewDataset,
    archive: ReviewDataset[],
    filter: HistoryFilter,
    locale: string
  ): Promise<MatchReview> {
    return this._call('analyze', { dataset, archive, filter, locale })
  }
  private _call<T>(kind: string, args: unknown): Promise<T> {
    if (!this._worker) {
      this._worker = createWorker({})
      const worker = this._worker
      this._worker.on('message', ({ id, result, error }) => {
        const item = this._pending.get(id)
        if (!item) return
        clearTimeout(item.timer)
        this._pending.delete(id)
        error ? item.reject(new Error(error)) : item.resolve(result)
      })
      worker.on('error', (error) => {
        if (this._worker === worker)
          this._fail(error instanceof Error ? error : new Error(String(error)))
      })
      worker.on('exit', () => {
        if (this._worker === worker) this._fail(new Error('Review worker exited'))
      })
    }
    const id = ++this._nextId
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this._fail(new Error('Review analysis timed out')), 30000)
      this._pending.set(id, { resolve, reject, timer })
      try {
        this._worker!.postMessage({ id, kind, args })
      } catch (error) {
        clearTimeout(timer)
        this._pending.delete(id)
        reject(error)
      }
    })
  }
  private _fail(error: Error) {
    for (const p of this._pending.values()) {
      clearTimeout(p.timer)
      p.reject(error)
    }
    this._pending.clear()
    const worker = this._worker
    this._worker = null
    void worker?.terminate()
  }
  dispose() {
    this._fail(new Error('Review closed'))
  }
}
