import { toFrames } from '../data-adapter/match-history/frames'
import { toBasicInfo } from '../data-adapter/match-history/match-basic'
import type { LcuOrSgpGameSummary } from '../data-adapter/wrapper'
import { contrast, finite, mean, ratio, WEIGHTS } from './math'
import {
  DIMENSIONS,
  POSITIONS,
  type Dimension,
  type MetricEvidence,
  type Position,
  type StrengthGameInput,
  type StrengthParticipant
} from './types'

function position(lane: string, role?: string): Position | null {
  if (role && lane === 'BOTTOM')
    return ['CARRY', 'DUO_CARRY'].includes(role)
      ? 'BOTTOM'
      : ['SUPPORT', 'DUO_SUPPORT'].includes(role)
        ? 'UTILITY'
        : null
  return POSITIONS.includes(lane as Position) ? (lane as Position) : null
}
export function participants(summary: LcuOrSgpGameSummary): StrengthParticipant[] {
  if (summary.source === 'sgp')
    return summary.data.json.participants.map((p) => ({
      puuid: p.puuid,
      id: p.participantId,
      championId: p.championId,
      teamId: p.teamId,
      position: position(p.teamPosition),
      win: p.win,
      kills: finite(p.kills),
      deaths: finite(p.deaths),
      assists: finite(p.assists),
      gold: finite(p.goldEarned),
      damage: finite(p.totalDamageDealtToChampions),
      towerDamage: finite(p.damageDealtToTurrets),
      deadTime: finite(p.totalTimeSpentDead),
      soloKills: finite(p.challenges?.soloKills),
      vision: finite(p.visionScore),
      wardsKilled: finite(p.wardsKilled),
      controlWards: finite(p.detectorWardsPlaced),
      healing: finite(p.totalHealsOnTeammates),
      shielding: finite(p.totalDamageShieldedOnTeammates),
      crowdControl: finite(p.timeCCingOthers)
    }))
  return summary.data.participants.map((p) => ({
    puuid:
      summary.data.participantIdentities.find((i) => i.participantId === p.participantId)?.player
        .puuid || '',
    id: p.participantId,
    championId: p.championId,
    teamId: p.teamId,
    position: position(p.timeline?.lane, p.timeline?.role),
    win: p.stats.win,
    kills: finite(p.stats.kills),
    deaths: finite(p.stats.deaths),
    assists: finite(p.stats.assists),
    gold: finite(p.stats.goldEarned),
    damage: finite(p.stats.totalDamageDealtToChampions),
    towerDamage: finite(p.stats.damageDealtToTurrets),
    deadTime: null,
    soloKills: null,
    vision: finite(p.stats.visionScore),
    wardsKilled: finite(p.stats.wardsKilled),
    controlWards: finite(p.stats.visionWardsBoughtInGame),
    healing: null,
    shielding: null,
    crowdControl: finite(p.stats.timeCCingOthers)
  }))
}
export function matchup(all: StrengthParticipant[], self: StrengthParticipant) {
  if (
    !self.position ||
    all.filter((p) => p.teamId === self.teamId && p.position === self.position).length !== 1
  )
    return null
  const enemies = all.filter((p) => p.teamId !== self.teamId && p.position === self.position)
  return enemies.length === 1 ? enemies[0] : null
}
export function qualifies(input: StrengthGameInput, puuid: string) {
  const basic = toBasicInfo(input.summary),
    all = participants(input.summary),
    self = all.find((p) => p.puuid === puuid)
  const early =
    input.summary.source === 'sgp'
      ? input.summary.data.json.participants.some((p) => p.gameEndedInEarlySurrender)
      : input.summary.data.participants.some((p) => p.stats.gameEndedInEarlySurrender)
  return (
    !!self &&
    basic.mapId === 11 &&
    [420, 440].includes(basic.queueId) &&
    basic.gameDuration >= 600 &&
    !early &&
    !basic.endOfGameResult?.startsWith('Abort_')
  )
}
export function extractGame(input: StrengthGameInput, puuid: string) {
  const basic = toBasicInfo(input.summary),
    all = participants(input.summary),
    self = all.find((p) => p.puuid === puuid)!
  const opponent = matchup(all, self)
  const frames = input.details ? toFrames(input.details) : []
  const metrics: MetricEvidence[] = []
  const add = (
    key: string,
    dimension: Dimension,
    family: string,
    a: number | null,
    b: number | null,
    options: {
      negative?: boolean
      applicable?: boolean
      context?: boolean
      sampledAt?: number
      unit?: MetricEvidence['unit']
    } = {}
  ) => {
    const status =
      options.applicable === false
        ? 'not-applicable'
        : a === null || b === null
          ? 'missing'
          : options.context
            ? 'context'
            : 'available'
    metrics.push({
      key,
      dimension,
      family,
      self: a,
      opponent: b,
      status,
      scored: !options.context && options.applicable !== false,
      score: status === 'available' ? contrast(a, b, options.negative) : null,
      unit: options.unit || 'number',
      sampledAt: options.sampledAt
    })
  }
  const get = (p: StrengthParticipant | null, key: keyof StrengthParticipant) =>
    p ? finite(p[key]) : null
  const support = self.position === 'UTILITY'
  const duo = (p: StrengthParticipant | null) =>
    p
      ? all.filter((x) => x.teamId === p.teamId && ['BOTTOM', 'UTILITY'].includes(x.position || ''))
      : []
  const validDuo = (p: StrengthParticipant | null) =>
    duo(p).length === 2 && new Set(duo(p).map((x) => x.position)).size === 2
  for (const minute of [10, 15]) {
    if (basic.gameDuration < minute * 60) continue
    const frame = frames.toSorted(
      (a, b) => Math.abs(a.timestamp - minute * 60000) - Math.abs(b.timestamp - minute * 60000)
    )[0]
    const usable = frame && Math.abs(frame.timestamp - minute * 60000) <= 30000
    const value = (p: StrengthParticipant | null, key: 'cs' | 'totalGold' | 'xp') => {
      if (!usable || !p) return null
      const group = support && key !== 'cs' ? (validDuo(p) ? duo(p) : []) : [p]
      if (!group.length) return null
      const values = group.map((player) => {
        const f = frame.participantFrames[player.id]
        if (!f) return null
        if (key !== 'cs') return finite(f[key])
        const cs = finite(f.minionsKilled),
          jungle = finite(f.jungleMinionsKilled)
        return cs === null || jungle === null ? null : cs + jungle
      })
      return values.some((v) => v === null) ? null : values.reduce<number>((a, b) => a + b!, 0)
    }
    for (const key of ['cs', 'totalGold', 'xp'] as const)
      add(`${key}${minute}`, 'lane', key, value(self, key), value(opponent, key), {
        applicable: !(support && key === 'cs'),
        sampledAt: usable ? frame.timestamp : undefined
      })
  }
  add('soloKills', 'lane', 'soloKills', self.soloKills, get(opponent, 'soloKills'), {
    applicable: !support && self.position !== 'JUNGLE'
  })
  const teamTotal = (p: StrengthParticipant | null, key: 'damage' | 'kills') => {
    if (!p) return null
    const values = all.filter((x) => x.teamId === p.teamId).map((x) => x[key])
    return values.some((v) => v === null) ? null : values.reduce<number>((a, b) => a + b!, 0)
  }
  const minutes = basic.gameDuration / 60
  add(
    'damageGold',
    'conversion',
    'damageGold',
    ratio(self.damage, self.gold),
    ratio(get(opponent, 'damage'), get(opponent, 'gold'))
  )
  add(
    'damageShare',
    'conversion',
    'damageShare',
    ratio(self.damage, teamTotal(self, 'damage')),
    ratio(get(opponent, 'damage'), teamTotal(opponent, 'damage')),
    { unit: 'percent' }
  )
  add(
    'towerDamage',
    'conversion',
    'towerDamage',
    ratio(self.towerDamage, minutes),
    ratio(get(opponent, 'towerDamage'), minutes),
    { unit: 'perMinute' }
  )
  add(
    'deaths',
    'survival',
    'deaths',
    ratio(self.deaths, minutes),
    ratio(get(opponent, 'deaths'), minutes),
    { negative: true, unit: 'perMinute' }
  )
  add(
    'deadTime',
    'survival',
    'deadTime',
    ratio(self.deadTime, basic.gameDuration),
    ratio(get(opponent, 'deadTime'), basic.gameDuration),
    { negative: true, unit: 'percent' }
  )
  const kp = (p: StrengthParticipant | null) =>
    p && p.kills !== null && p.assists !== null
      ? ratio(p.kills + p.assists, teamTotal(p, 'kills'))
      : null
  add('participation', 'teamwork', 'participation', kp(self), kp(opponent), { unit: 'percent' })
  const events = frames.flatMap<{
    type: string
    timestamp: number
    killerId?: number
    assistingParticipantIds?: number[]
  }>((f) => f.events)
  const involved = (
    e: { killerId?: number; assistingParticipantIds?: number[] },
    p: StrengthParticipant
  ) => e.killerId === p.id || e.assistingParticipantIds?.includes(p.id)
  const eventCount = (p: StrengthParticipant | null, type: 'early' | 'objective' | 'unassisted') =>
    !p || !frames.length
      ? null
      : events.filter((e) => {
          if (type === 'early')
            return e.type === 'CHAMPION_KILL' && e.timestamp <= 14 * 60000 && involved(e, p)
          if (type === 'unassisted')
            return (
              e.type === 'CHAMPION_KILL' &&
              e.killerId === p.id &&
              Array.isArray(e.assistingParticipantIds) &&
              e.assistingParticipantIds.length === 0
            )
          return ['ELITE_MONSTER_KILL', 'BUILDING_KILL'].includes(e.type) && involved(e, p)
        }).length
  add(
    'earlyParticipation',
    'teamwork',
    'earlyParticipation',
    eventCount(self, 'early'),
    eventCount(opponent, 'early')
  )
  add(
    'objectives',
    'teamwork',
    'objectives',
    eventCount(self, 'objective'),
    eventCount(opponent, 'objective')
  )
  add(
    'unassisted',
    'teamwork',
    'unassisted',
    eventCount(self, 'unassisted'),
    eventCount(opponent, 'unassisted'),
    { context: true }
  )
  for (const [key, field] of [
    ['vision', 'vision'],
    ['wardsKilled', 'wardsKilled'],
    ['controlWards', 'controlWards']
  ] as const)
    add(key, 'vision', key, ratio(self[field], minutes), ratio(get(opponent, field), minutes), {
      unit: 'perMinute',
      context: key === 'controlWards' && input.summary.source === 'lcu'
    })
  for (const key of ['healing', 'shielding', 'crowdControl'] as const)
    add(key, 'teamwork', key, self[key], get(opponent, key), { context: true })
  const dimensions = Object.fromEntries(
    DIMENSIONS.map((d) => {
      const relevant = metrics.filter((m) => m.dimension === d && m.scored)
      const families = [...new Set(relevant.map((m) => m.family))]
      const scores = families.map((f) =>
        mean(relevant.filter((m) => m.family === f && m.score !== null).map((m) => m.score!))
      )
      return [
        d,
        {
          score: mean(scores.filter((s) => s !== null)),
          coverage: families.length ? scores.filter((s) => s !== null).length / families.length : 0
        }
      ]
    })
  ) as Record<Dimension, { score: number | null; coverage: number }>
  const weights = self.position ? WEIGHTS[self.position] : null
  const coverage = weights
    ? DIMENSIONS.reduce((s, d) => s + weights[d] * dimensions[d].coverage, 0)
    : 0
  const performance =
    weights && coverage > 0
      ? DIMENSIONS.reduce(
          (s, d) => s + weights[d] * dimensions[d].coverage * (dimensions[d].score ?? 0),
          0
        ) / coverage
      : null
  return { basic, all, self, opponent, metrics, dimensions, coverage, performance }
}
