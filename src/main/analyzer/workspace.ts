import { AkariIpcMain } from '@main/shards/ipc'
import { LeagueClientMain } from '@main/shards/league-client'
import { SgpMain } from '@main/shards/sgp'
import { StrengthCache } from '@main/shards/player-strength/cache'
import { Shard, type IAkariShardInitDispose } from '@shared/akari-shard'
import { ANALYZER_NAMESPACE } from '@shared/player-strength/workspace'
import { app } from 'electron'
import { reaction, type IReactionDisposer } from 'mobx'
import path from 'node:path'
import { z } from 'zod'
import { AnalyzerWorkspaceController } from './workspace-controller'

const identity = z.string().min(1).max(200)
@Shard(ANALYZER_NAMESPACE)
export class AnalyzerWorkspaceMain implements IAkariShardInitDispose {
  private readonly _controller: AnalyzerWorkspaceController
  private _stop?: IReactionDisposer
  private readonly _owners = new Set<number>()
  constructor(
    private readonly _ipc: AkariIpcMain,
    private readonly _client: LeagueClientMain,
    private readonly _sgp: SgpMain
  ) {
    this._controller = new AnalyzerWorkspaceController(
      _client,
      _sgp,
      new StrengthCache(path.join(app.getPath('userData'), 'PlayerStrength'))
    )
  }
  async onInit() {
    this._ipc.onCall(ANALYZER_NAMESPACE, 'list', () => this._controller.list())
    this._ipc.onCall(ANALYZER_NAMESPACE, 'query', (event, input, puuid) => {
      const owner = event.sender.id
      if (!this._owners.has(owner)) {
        this._owners.add(owner)
        event.sender.once('destroyed', () => {
          this._controller.cancelOwner(owner)
          this._owners.delete(owner)
        })
      }
      return this._controller.query(
        owner,
        z.string().max(200).parse(input).trim(),
        puuid === undefined ? undefined : identity.parse(puuid)
      )
    })
    this._ipc.onCall(ANALYZER_NAMESPACE, 'match', (event, serverId, gameId) =>
      this._controller.match(
        event.sender.id,
        identity.parse(serverId).toUpperCase(),
        z.number().int().positive().parse(gameId)
      )
    )
    this._ipc.onCall(ANALYZER_NAMESPACE, 'cancel', (event) =>
      this._controller.cancelOwner(event.sender.id)
    )
    this._stop = reaction(
      () => [
        this._client.state.connectionState,
        this._client.data.summoner.me?.puuid,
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
