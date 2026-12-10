import { parentPort, workerData } from 'node:worker_threads'
import { analyzeStrength, refreshStrengthReport } from '@shared/player-strength/model'
import type { StrengthModelInput, StrengthReport } from '@shared/player-strength/types'

const input = workerData as StrengthModelInput | { cachedReport: StrengthReport }
parentPort!.postMessage(
  'cachedReport' in input ? refreshStrengthReport(input.cachedReport) : analyzeStrength(input)
)
