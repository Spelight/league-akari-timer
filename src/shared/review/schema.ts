import { z } from 'zod'

import { REVIEW_ADAPTER_VERSION, matchKey } from './types'

const quantity = z.number().finite().nonnegative()
const optionalQuantity = quantity.nullable()
const identifier = z.number().int().nonnegative()
const boundedText = z.string().min(1).max(300)
export const reviewJobSchema = z.object({
  id: boundedText,
  serverId: boundedText,
  puuid: boundedText,
  source: z.enum(['lcu', 'sgp']),
  status: z.enum(['queued', 'running', 'paused', 'completed', 'failed', 'cancelled']),
  cursor: identifier.max(100000),
  requested: identifier.min(1).max(100),
  loaded: identifier.max(100),
  detailsLoaded: identifier.max(20),
  error: z.string().max(10000).nullable(),
  incremental: z.boolean().optional()
})
export const reviewBookmarkSchema = z
  .object({
    id: boundedText,
    serverId: boundedText,
    gameId: identifier.positive(),
    puuid: boundedText,
    gameTime: optionalQuantity,
    createdAt: quantity,
    clock: z.enum(['exact', 'uncertain'])
  })
  .refine((b) => (b.gameTime === null) === (b.clock === 'uncertain'))
export const reviewFocusSchema = z.object({
  id: boundedText,
  metric: z.enum([
    'csPerMinute',
    'goldPerMinute',
    'damagePerMinute',
    'damageShare',
    'killParticipation',
    'deaths',
    'visionPerMinute',
    'towerDamage',
    'controlSeconds',
    'allyHealing',
    'allyShielding'
  ]),
  direction: z.enum(['increase', 'decrease']),
  target: quantity,
  baseline: quantity,
  sampleCount: identifier.min(10),
  createdAt: quantity,
  originMatchKey: boundedText,
  title: z.string().max(1000),
  suggestion: z.string().max(10000),
  observations: z
    .array(z.object({ matchKey: boundedText, value: quantity, met: z.boolean() }))
    .max(5)
})
const metrics = z.object({
  csPerMinute: optionalQuantity,
  goldPerMinute: optionalQuantity,
  damagePerMinute: optionalQuantity,
  damageShare: quantity.max(1).nullable(),
  killParticipation: quantity.max(1).nullable(),
  deaths: optionalQuantity,
  visionPerMinute: optionalQuantity,
  towerDamage: optionalQuantity,
  controlSeconds: optionalQuantity,
  allyHealing: optionalQuantity,
  allyShielding: optionalQuantity
})

/** Validate imported archives before starting a database transaction. */
export const reviewDatasetSchema = z
  .object({
    serverId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .refine((v) => v === v.toUpperCase()),
    gameId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    key: z.string().max(200),
    source: z.enum(['lcu', 'sgp']),
    fetchedAt: quantity,
    adapterVersion: z.literal(REVIEW_ADAPTER_VERSION),
    gameVersion: z.string().max(100),
    createdAt: quantity,
    duration: quantity,
    queueId: identifier,
    mapId: identifier,
    mode: z.string().max(100),
    baselineEligible: z.boolean(),
    exclusions: z.array(z.string().max(100)).max(30),
    players: z
      .array(
        z.object({
          puuid: z.string().max(200),
          participantId: identifier.positive(),
          name: z.string().max(300),
          championId: identifier,
          teamId: identifier,
          role: z.enum(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']).nullable(),
          win: z.boolean(),
          kills: identifier,
          deaths: identifier,
          assists: identifier,
          metrics
        })
      )
      .min(1)
      .max(20),
    frames: z
      .array(
        z.object({
          timestamp: quantity,
          players: z.record(
            z.string().regex(/^\d+$/),
            z.object({
              gold: optionalQuantity,
              cs: optionalQuantity,
              xp: optionalQuantity,
              damage: optionalQuantity
            })
          )
        })
      )
      .max(10000),
    events: z
      .array(
        z.object({
          id: z.string().max(200),
          timestamp: quantity,
          type: z.string().max(100),
          killerId: identifier.nullable(),
          victimId: identifier.nullable(),
          assistingIds: z.array(identifier).max(20),
          position: z.object({ x: z.number().finite(), y: z.number().finite() }).nullable(),
          teamId: identifier.nullable(),
          name: z.string().max(200)
        })
      )
      .max(100000),
    capabilities: z.object({ summary: z.literal(true), frames: z.boolean(), events: z.boolean() })
  })
  .superRefine((data, context) => {
    const invalid = (message: string) => context.addIssue({ code: 'custom', message })
    if (data.key !== matchKey(data)) invalid('Conflicting match identity')
    if (new Set(data.players.map((p) => p.participantId)).size !== data.players.length)
      invalid('Duplicate participant')
    if (
      data.baselineEligible &&
      (data.exclusions.length > 0 ||
        data.players.length !== 10 ||
        data.duration < 600 ||
        data.mapId !== 11 ||
        data.mode !== 'CLASSIC' ||
        ![400, 420, 430, 440, 490].includes(data.queueId))
    )
      invalid('Invalid historical baseline')
    if (data.frames.some((f, i) => i > 0 && f.timestamp < data.frames[i - 1].timestamp))
      invalid('Unordered frames')
    if (data.events.some((e, i) => i > 0 && e.timestamp < data.events[i - 1].timestamp))
      invalid('Unordered events')
    if (new Set(data.events.map((e) => e.id)).size !== data.events.length)
      invalid('Duplicate event')
    if (data.capabilities.frames !== !!data.frames.length) invalid('Invalid frame availability')
    if (!data.capabilities.events && data.events.length) invalid('Invalid event availability')
  })
