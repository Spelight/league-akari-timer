import { analyzeReview } from '@shared/review/analysis'
import { normalizeReview } from '@shared/review/normalize'
import { parentPort } from 'node:worker_threads'

parentPort?.on('message', ({ id, kind, args }) => {
  try {
    const result =
      kind === 'normalize'
        ? normalizeReview(args.input, args.fetchedAt)
        : analyzeReview(args.dataset, args.archive, args.filter, args.locale)
    parentPort!.postMessage({ id, result })
  } catch (error) {
    parentPort!.postMessage({ id, error: error instanceof Error ? error.message : String(error) })
  }
})
