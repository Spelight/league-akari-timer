import type { StrengthParticipant } from './types'

export const ANALYZER_NAMESPACE = 'analyzer-workspace-main'
export interface AnalyzerPlayer {
  serverId: string
  puuid: string
  name: string | null
  updatedAt: number
  games: number
}
export interface AnalyzerMatch {
  gameId: number
  participants: (StrengthParticipant & { name: string | null })[]
}
