import { IAkariShardInitDispose, Shard } from '@shared/akari-shard'
import { POSITIONS, STRENGTH_NAMESPACE } from '@shared/player-strength/types'
import { app } from 'electron'
import { reaction, type IReactionDisposer } from 'mobx'
import path from 'node:path'
import { z } from 'zod'
import { AkariIpcMain } from '../ipc'
import { LeagueClientMain } from '../league-client'
import { SgpMain } from '../sgp'
import { StrengthAnalysisController } from './analysis-controller'
import { StrengthCache } from './cache'

const identity = z.string().min(1).max(200)
const requestSchema = z
  .object({
    serverId: identity,
    puuid: identity,
    queues: z
      .array(z.union([z.literal(420), z.literal(440)]))
      .min(1)
      .max(2)
      .transform((q) => [...new Set(q)]),
    count: z.number().int().min(1).max(200),
    from: z.number().finite().nonnegative(),
    to: z.number().finite().nonnegative(),
    position: z.enum(POSITIONS).nullable(),
    championId: z.number().int().positive().nullable()
  })
  .refine((r) => r.from <= r.to && r.to <= Date.now() + 86400000, 'invalidDates')

@Shard(STRENGTH_NAMESPACE)
export class PlayerStrengthMain implements IAkariShardInitDispose {
  static id = STRENGTH_NAMESPACE
  private readonly _controller: StrengthAnalysisController
  private readonly _owners = new Set<number>()
  private _stop: IReactionDisposer | null = null
  constructor(
    private readonly _ipc: AkariIpcMain,
    private readonly _leagueClient: LeagueClientMain,
    private readonly _sgp: SgpMain
  ) {
    this._controller = new StrengthAnalysisController(
      _ipc,
      _leagueClient,
      _sgp,
      new StrengthCache(path.join(app.getPath('userData'), 'PlayerStrength'))
    )
  }
  async onInit() {
    this._ipc.onCall(PlayerStrengthMain.id, 'analyze', (event, id, request) => {
      const parsed = requestSchema.parse(request)
      parsed.serverId = parsed.serverId.toUpperCase()
      const owner = event.sender.id
      if (!this._owners.has(owner)) {
        this._owners.add(owner)
        event.sender.once('destroyed', () => {
          this._controller.cancel(owner)
          this._owners.delete(owner)
        })
      }
      return this._controller.analyze(event.sender.id, identity.parse(id), parsed)
    })
    this._ipc.onCall(PlayerStrengthMain.id, 'cancel', (event, id) =>
      this._controller.cancel(event.sender.id, identity.parse(id))
    )
    this._ipc.onCall(PlayerStrengthMain.id, 'latest', (_event, serverId, puuid) =>
      this._controller.latest(identity.parse(serverId).toUpperCase(), identity.parse(puuid))
    )
    this._ipc.onCall(PlayerStrengthMain.id, 'clearCache', () => this._controller.clear())
    this._stop = reaction(
      () => [
        this._leagueClient.state.connectionState,
        this._leagueClient.data.summoner.me?.puuid,
        this._sgp.state.availability.sgpServerId
      ],
      () => this._controller.cancelAll()
    )
  }
  async onDispose() {
    this._stop?.()
    this._controller.cancelAll()
  }
}
