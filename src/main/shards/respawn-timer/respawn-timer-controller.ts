import { riotId, summonerName } from '@shared/utils/name'
import { compareShallow, runInAction } from 'mobx'

import { RESPAWN_TIMER_POLL_INTERVAL, type RespawnTimerMainContext } from './context'

export class RespawnTimerController {
  private _timerId: NodeJS.Timeout | null = null
  private _isStarted = false
  private _controller: AbortController | null = null

  constructor(private readonly context: RespawnTimerMainContext) {}

  watch() {
    this._watchGameflow()
  }

  dispose() {
    this._stopRespawnTimerPoll()
  }

  applyEnabledSettingSideEffect(enabled: boolean) {
    if (enabled && this.context.leagueClient.data.gameflow.phase === 'InProgress') {
      this._startRespawnTimerPoll()
    } else if (enabled === false) {
      this._stopRespawnTimerPoll()
    }
  }

  private _watchGameflow() {
    const { leagueClient, mobxUtils, settings, state } = this.context

    mobxUtils.reaction(
      () => [leagueClient.data.gameflow.phase, settings.enabled],
      ([phase, enabled]) => {
        if (phase === 'InProgress' && enabled) {
          this._startRespawnTimerPoll()
        } else {
          runInAction(() => {
            state.info = {
              isDead: false,
              timeLeft: 0,
              totalTime: 0
            }
          })
          this._stopRespawnTimerPoll()
        }
      },
      { equals: compareShallow, fireImmediately: true }
    )
  }

  private async _queryRespawnTime(controller: AbortController) {
    const { gameClient, leagueClient, logger, state } = this.context

    const me = leagueClient.data.summoner.me
    if (!me) {
      logger.warn('Seems like summoner info is not loaded')
      return
    }

    try {
      const playerList = (
        await gameClient.api.getLiveClientDataPlayerList({
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(2000)])
        })
      ).data
      if (
        controller.signal.aborted ||
        this._controller !== controller ||
        leagueClient.data.summoner.me?.puuid !== me.puuid
      )
        return
      const self = playerList.find((p) => {
        if (p.riotId) {
          return p.riotId === riotId(me)
        }

        if (p.summonerName) {
          return summonerName(p.summonerName) === riotId(me)
        }

        return p.summonerName === me.internalName
      })

      if (self) {
        if (!state.info.isDead && self.isDead) {
          runInAction(() => (state.info.totalTime = self.respawnTimer))
        }

        runInAction(() => {
          state.info = {
            isDead: self.isDead,
            timeLeft: self.respawnTimer,
            totalTime: state.info.totalTime
          }
        })
      }
    } catch {}
  }

  private _startRespawnTimerPoll() {
    if (this._isStarted) {
      return
    }

    this.context.logger.info('Respawn timer polling started')

    this._isStarted = true
    const controller = new AbortController()
    this._controller = controller
    const poll = async () => {
      await this._queryRespawnTime(controller)
      if (!controller.signal.aborted) this._timerId = setTimeout(poll, RESPAWN_TIMER_POLL_INTERVAL)
    }
    void poll()
  }

  private _stopRespawnTimerPoll() {
    this._controller?.abort()
    this._controller = null
    if (!this._isStarted) {
      return
    }

    this.context.logger.info('Respawn timer polling stopped')

    this._isStarted = false
    if (this._timerId) {
      clearTimeout(this._timerId)
      this._timerId = null
    }

    runInAction(() => {
      this.context.state.info = {
        isDead: false,
        timeLeft: 0,
        totalTime: 0
      }
    })
  }
}
