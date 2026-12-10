import { parentPort, workerData } from 'node:worker_threads'
import { analyzeStrength } from '@shared/player-strength/model'
import type { StrengthModelInput } from '@shared/player-strength/types'

parentPort!.postMessage(analyzeStrength(workerData as StrengthModelInput))
