import type { LcuOrSgpGameDetails, LcuOrSgpGameSummary } from '../data-adapter/wrapper'

export const REVIEW_ANALYSIS_VERSION = 2
export const REVIEW_ADAPTER_VERSION = 1
export const REVIEW_NAMESPACE = 'review-main'
export type ReviewRole = 'TOP' | 'JUNGLE' | 'MIDDLE' | 'BOTTOM' | 'UTILITY'
export type ReviewDimension =
  'lane' | 'economy' | 'combat' | 'survival' | 'map' | 'objectives' | 'utility'
export type ReviewMetric =
  | 'csPerMinute'
  | 'goldPerMinute'
  | 'damagePerMinute'
  | 'damageShare'
  | 'killParticipation'
  | 'deaths'
  | 'visionPerMinute'
  | 'towerDamage'
  | 'controlSeconds'
  | 'allyHealing'
  | 'allyShielding'
export interface MatchIdentity {
  serverId: string
  gameId: number
}
export const matchKey = (identity: MatchIdentity) =>
  JSON.stringify([identity.serverId.toUpperCase(), identity.gameId])
export const playerKey = (serverId: string, puuid: string) =>
  JSON.stringify([serverId.toUpperCase(), puuid])
export interface ReviewPlayer {
  puuid: string
  participantId: number
  name: string
  championId: number
  teamId: number
  role: ReviewRole | null
  win: boolean
  kills: number
  deaths: number
  assists: number
  metrics: Record<ReviewMetric, number | null>
}
export interface ReviewFrame {
  timestamp: number
  players: Record<
    number,
    { gold: number | null; cs: number | null; xp: number | null; damage: number | null }
  >
}
export interface ReviewEvent {
  id: string
  timestamp: number
  type: string
  killerId: number | null
  victimId: number | null
  assistingIds: number[]
  position: { x: number; y: number } | null
  teamId: number | null
  name: string
}
export interface ReviewDataset extends MatchIdentity {
  key: string
  source: 'sgp' | 'lcu'
  fetchedAt: number
  adapterVersion: number
  gameVersion: string
  createdAt: number
  duration: number
  queueId: number
  mapId: number
  mode: string
  baselineEligible: boolean
  exclusions: string[]
  players: ReviewPlayer[]
  frames: ReviewFrame[]
  events: ReviewEvent[]
  capabilities: { summary: true; frames: boolean; events: boolean }
}
export interface ArchiveInput extends MatchIdentity {
  summary: LcuOrSgpGameSummary
  details?: LcuOrSgpGameDetails | null
}
export interface ReviewFinding {
  id: string
  dimension: ReviewDimension
  kind: 'strength' | 'attention' | 'context'
  title: string
  description: string
  suggestion: string | null
  evidence: { label: string; value: number | string; unit?: string }[]
  eventIds: string[]
  timestamp: number | null
  sampleCount: number
  basis: 'fact' | 'association'
  limitation: string | null
  priority: number
}
export interface ReviewSegment {
  id: string
  start: number
  end: number
  eventIds: string[]
  recordedParticipants: number[]
  spatial: boolean
}
export interface HistoryComparison {
  metric: ReviewMetric
  current: number | null
  count: number
  median: number | null
  lowerQuartile: number | null
  upperQuartile: number | null
  recentMedian: number | null
  priorMedian: number | null
}
export interface HistoryFilter {
  count: 10 | 20 | 50
  days: number
  from?: number
  to?: number
  sameChampion: boolean
}
export interface FocusRecommendation {
  id: string
  metric: ReviewMetric
  direction: 'increase' | 'decrease'
  target: number
  baseline: number
  sampleCount: number
  createdAt: number
  originMatchKey: string
  title: string
  suggestion: string
  observations: { matchKey: string; value: number; met: boolean }[]
}
export interface Bookmark extends MatchIdentity {
  id: string
  puuid: string
  gameTime: number | null
  createdAt: number
  clock: 'exact' | 'uncertain'
}
export interface PlayerReview {
  player: ReviewPlayer
  opponent: ReviewPlayer | null
  findings: ReviewFinding[]
  highlights: ReviewFinding[]
  history: HistoryComparison[]
  historyMatchKeys: string[]
  crossPatch: boolean
  focus: FocusRecommendation | null
  dimensions: { id: ReviewDimension; available: boolean; findings: ReviewFinding[] }[]
  narratives: Record<ReviewScope, ReviewNarrative>
}
export type ReviewScope = 'full' | 'early' | 'middle' | 'late'
export interface ReviewParagraph {
  id: string
  title: string
  paragraphs: string[]
  suggestion: string | null
  evidence: { label: string; value: string }[]
  eventIds: string[]
  start: number | null
  end: number | null
  limitation: string | null
}
export interface ReviewNarrative {
  overview: ReviewParagraph
  matchup: ReviewParagraph | null
  economy: ReviewParagraph | null
  moments: ReviewParagraph[]
  history: ReviewParagraph
  nextStep: string | null
}
export interface MatchReview {
  dataset: ReviewDataset
  players: PlayerReview[]
  segments: ReviewSegment[]
  analysisVersion: number
  bookmarks: Bookmark[]
  generatedAt: number
}
export interface ReviewJob {
  id: string
  serverId: string
  puuid: string
  source: 'lcu' | 'sgp'
  status: 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled'
  cursor: number
  requested: number
  loaded: number
  detailsLoaded: number
  error: string | null
  incremental?: boolean
}
export interface FollowedPlayer {
  serverId: string
  puuid: string
  name: string
  followed: boolean
}
