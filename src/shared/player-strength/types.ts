import type { LcuOrSgpGameDetails, LcuOrSgpGameSummary } from '../data-adapter/wrapper'

export const STRENGTH_NAMESPACE = 'player-strength-main'
export const MODEL_VERSION = 'strength-v1.1.0'
export const POSITIONS = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const
export const DIMENSIONS = ['lane', 'conversion', 'survival', 'teamwork', 'vision'] as const
export type Position = (typeof POSITIONS)[number]
export type Dimension = (typeof DIMENSIONS)[number]
export type RankedQueue = 420 | 440
export interface StrengthRequest {
  serverId: string
  puuid: string
  queues: RankedQueue[]
  count: number
  from: number
  to: number
  position: Position | null
  championId: number | null
}
export interface RankSnapshot {
  serverId: string
  puuid: string
  queue: RankedQueue
  sampledAt: number
  tier: string | null
  division: string | null
  provisional: boolean
  source: 'lcu' | 'sgp'
}
export interface StrengthGameInput {
  summary: LcuOrSgpGameSummary
  details?: LcuOrSgpGameDetails
}
export interface StrengthParticipant {
  puuid: string
  id: number
  championId: number
  teamId: number
  position: Position | null
  win: boolean
  kills: number | null
  deaths: number | null
  assists: number | null
  gold: number | null
  damage: number | null
  towerDamage: number | null
  deadTime: number | null
  soloKills: number | null
  vision: number | null
  wardsKilled: number | null
  controlWards: number | null
  healing: number | null
  shielding: number | null
  crowdControl: number | null
}
export interface MetricEvidence {
  key: string
  dimension: Dimension
  family: string
  self: number | null
  opponent: number | null
  score: number | null
  status: 'available' | 'missing' | 'not-applicable' | 'context'
  scored: boolean
  sampledAt?: number
  unit: 'number' | 'percent' | 'perMinute' | 'seconds'
}
export interface GameRankEvidence {
  puuid: string
  teamId: number
  position: Position | null
  championId: number
  ordinal: number | null
  snapshot: RankSnapshot | null
  reliability: number
}
export interface StrengthGame {
  teamId: number
  gameId: number
  serverId: string
  queue: RankedQueue
  playedAt: number
  duration: number
  patch: string
  source: 'lcu' | 'sgp'
  position: Position | null
  championId: number
  win: boolean
  kda: [number | null, number | null, number | null]
  opponentChampionId: number | null
  metrics: MetricEvidence[]
  dimensions: Record<Dimension, { score: number | null; coverage: number }>
  coverage: number
  performance: number | null
  anchor: number | null
  enemyRank: number | null
  allyRank: number | null
  rankCount: number
  ranks: GameRankEvidence[]
  weight: number
  eligible: boolean
  reasons: string[]
}
export interface RankRange {
  center: number
  lower: number
  upper: number
}
export interface StrengthBlock {
  gameIds: number[]
  from: number
  to: number
  center: number
}
export interface StrengthQueueReport {
  queue: RankedQueue
  games: StrengthGame[]
  selectedCount: number
  validCount: number
  effectiveCount: number
  timelineCount: number
  wins: number
  coverage: number
  anchor: number | null
  performance: number | null
  range: RankRange | null
  saturated: boolean
  dimensions: Record<Dimension, { score: number | null; impact: number | null; count: number }>
  potential: {
    status: 'unavailable' | 'provisional' | 'not-demonstrated' | 'supported'
    position: Position | null
    range: RankRange | null
    blocks: StrengthBlock[]
    count: number
  }
  validation: {
    generatedAt: number
    nextGames: number
    originalRange: RankRange
    observedRange: RankRange | null
  } | null
  warnings: string[]
}
export interface StrengthReport {
  modelVersion: string
  generatedAt: number
  request: StrengthRequest
  queues: StrengthQueueReport[]
}
export interface StrengthProgress {
  jobId: string
  stage: 'history' | 'details' | 'ranks' | 'analysis'
  completed: number
  total: number
  queue: RankedQueue
}
export interface StrengthModelInput {
  request: StrengthRequest
  games: StrengthGameInput[]
  ranks: RankSnapshot[]
  now: number
  warnings?: Partial<Record<RankedQueue, string[]>>
}
