import { toFrames } from '../data-adapter/match-history/frames'
import { toBasicInfo } from '../data-adapter/match-history/match-basic'
import { toParticipants } from '../data-adapter/match-history/participants'
import {
  type ArchiveInput,
  REVIEW_ADAPTER_VERSION,
  type ReviewDataset,
  type ReviewEvent,
  type ReviewRole,
  matchKey
} from './types'

const number = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null
const perMinute = (value: unknown, duration: number) =>
  number(value) === null || duration <= 0 ? null : Number(value) / (duration / 60)
const roles = new Set(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'])

export function normalizeReview(input: ArchiveInput, fetchedAt: number): ReviewDataset {
  if (
    !input.serverId.trim() ||
    !Number.isSafeInteger(input.gameId) ||
    input.gameId <= 0 ||
    input.summary.gameId !== input.gameId
  )
    throw new Error('Invalid match identity')
  if (
    input.details &&
    (input.details.gameId !== input.gameId || input.details.source !== input.summary.source)
  )
    throw new Error('Summary/detail identity mismatch')
  const basic = toBasicInfo(input.summary)
  const participants = toParticipants(input.summary, basic)
  if (basic.gameId !== input.gameId || !participants.length || participants.length > 20)
    throw new Error('Invalid match participants')
  const raw =
    input.summary.source === 'sgp'
      ? input.summary.data.json.participants
      : input.summary.data.participants
  const stats = new Map(raw.map((p: any) => [p.participantId, p.stats ?? p] as const))
  const exclusions: string[] = []
  if (
    participants.length !== 10 ||
    new Set(participants.map((p) => p.participantId)).size !== 10 ||
    [100, 200].some((team) => participants.filter((p) => p.teamId === team).length !== 5)
  )
    exclusions.push('incomplete-roster')
  if (basic.mapId !== 11 || basic.gameMode !== 'CLASSIC') exclusions.push('unsupported-mode')
  if (![400, 420, 430, 440, 490].includes(basic.queueId)) exclusions.push('unsupported-queue')
  if (basic.gameDuration < 600 || participants.some((p) => p.gameEndedInEarlySurrender))
    exclusions.push('short-or-remake')
  const players = participants.map((p) => {
    const s = stats.get(p.participantId) as Record<string, unknown>
    const ownDamage = number(s.totalDamageDealtToChampions)
    const team = participants
      .filter((other) => other.teamId === p.teamId)
      .map((other) => number((stats.get(other.participantId) as any)?.totalDamageDealtToChampions))
    const totalDamage = team.every((v) => v !== null)
      ? team.reduce<number>((a, b) => a + b!, 0)
      : null
    const cs = number(s.totalMinionsKilled),
      jungle = number(s.neutralMinionsKilled)
    const teamKills = participants
      .filter((other) => other.teamId === p.teamId)
      .reduce((a, b) => a + b.kills, 0)
    const role = p.position?.toUpperCase() ?? ''
    return {
      puuid: p.puuid,
      participantId: p.participantId,
      name: [p.gameName, p.tagLine].filter(Boolean).join('#'),
      championId: p.championId,
      teamId: p.teamId,
      role: roles.has(role) ? (role as ReviewRole) : null,
      win: p.win,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      metrics: {
        csPerMinute:
          cs === null || jungle === null ? null : perMinute(cs + jungle, basic.gameDuration),
        goldPerMinute: perMinute(s.goldEarned, basic.gameDuration),
        damagePerMinute: perMinute(ownDamage, basic.gameDuration),
        damageShare: ownDamage !== null && totalDamage ? ownDamage / totalDamage : null,
        killParticipation: teamKills > 0 ? (p.kills + p.assists) / teamKills : null,
        deaths: number(s.deaths),
        visionPerMinute: perMinute(s.visionScore, basic.gameDuration),
        towerDamage: number(s.damageDealtToTurrets ?? s.totalDamageToTowers),
        controlSeconds: number(s.timeCCingOthers),
        allyHealing: number(s.totalHealsOnTeammates),
        allyShielding: number(s.totalDamageShieldedOnTeammates)
      }
    }
  })
  const frames = input.details ? toFrames(input.details) : []
  const events: ReviewEvent[] = []
  const seen = new Set<string>()
  const normalizedFrames = frames
    .filter((f) => number(f.timestamp) !== null)
    .map((f) => {
      for (const [index, e] of (f.events ?? []).entries()) {
        const event = e as any
        if (number(event.timestamp) === null || typeof event.type !== 'string') continue
        const id = `${f.timestamp}:${index}:${event.type}`
        if (seen.has(id)) continue
        seen.add(id)
        events.push({
          id,
          timestamp: event.timestamp,
          type: event.type,
          killerId: number(event.killerId),
          victimId: number(event.victimId),
          assistingIds: Array.isArray(event.assistingParticipantIds)
            ? event.assistingParticipantIds.filter((id: unknown) => number(id) !== null)
            : [],
          position:
            number(event.position?.x) !== null && number(event.position?.y) !== null
              ? { x: event.position.x, y: event.position.y }
              : null,
          teamId: number(event.killerTeamId ?? event.teamId),
          name: String(
            [event.monsterType, event.buildingType, event.itemId, event.wardType, event.type].find(
              (value) => value !== null && value !== undefined && String(value).trim() !== ''
            )
          )
        })
      }
      return {
        timestamp: f.timestamp,
        players: Object.fromEntries(
          Object.entries(f.participantFrames ?? {}).map(([id, p]) => {
            const v = p as any
            const cs = number(v.minionsKilled),
              jungle = number(v.jungleMinionsKilled)
            return [
              id,
              {
                gold: number(v.totalGold),
                cs: cs === null || jungle === null ? null : cs + jungle,
                xp: number(v.xp),
                damage: number(v.damageStats?.totalDamageDoneToChampions)
              }
            ]
          })
        )
      }
    })
    .sort((a, b) => a.timestamp - b.timestamp)
  return {
    serverId: input.serverId.toUpperCase(),
    gameId: input.gameId,
    key: matchKey(input),
    source: input.summary.source,
    fetchedAt,
    adapterVersion: REVIEW_ADAPTER_VERSION,
    gameVersion: basic.gameVersion,
    createdAt: basic.gameCreation,
    duration: basic.gameDuration,
    queueId: basic.queueId,
    mapId: basic.mapId,
    mode: basic.gameMode,
    baselineEligible: !exclusions.length,
    exclusions,
    players,
    frames: normalizedFrames,
    events: events.sort((a, b) => a.timestamp - b.timestamp),
    capabilities: {
      summary: true,
      frames: normalizedFrames.length > 0,
      events: !!input.details && frames.length > 0
    }
  }
}
