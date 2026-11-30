import type { TimerLiveData } from '@shared/cd-timer'
import type { GameClientHttpApiAxiosHelper } from '@shared/http-api-axios-helper/game-client'
import { observable, observableRef, runInAction } from 'mobx'

import type { LeagueClientMain } from '../league-client'
import type { MobxUtilsMain } from '../mobx-utils'
import { TimerLiveDataLoader } from './live-data-loader'

/** One live clock shared by bookmarks and timers, regardless of window visibility. */
export class GameLiveDataController {
  readonly state = observable({ data: null as TimerLiveData | null }, { data: observableRef })
  private readonly _loader: TimerLiveDataLoader
  private _watch: (() => void) | null = null
  constructor(
    api: GameClientHttpApiAxiosHelper,
    private readonly _leagueClient: LeagueClientMain,
    private readonly _mobxUtils: MobxUtilsMain
  ) {
    this._loader = new TimerLiveDataLoader(api, (data) =>
      runInAction(() => {
        this.state.data = data
      })
    )
  }
  start() {
    this._watch = this._mobxUtils.reaction(
      () =>
        JSON.stringify([
          this._leagueClient.data.gameflow.phase,
          this._leagueClient.data.gameflow.session?.gameData.gameId,
          this._leagueClient.data.summoner.me?.puuid
        ]),
      () => {
        if (this._leagueClient.data.gameflow.phase === 'InProgress') this._loader.start()
        else this._loader.stop()
      },
      { fireImmediately: true }
    )
  }
  dispose() {
    this._watch?.()
    this._loader.stop()
  }
}
