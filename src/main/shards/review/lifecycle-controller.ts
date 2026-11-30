import type { ReviewContext } from './context'
import type { ReviewHistoryLoader } from './history-loader'

export class ReviewLifecycleController {
  private _watch: (() => void) | null = null
  private _timer: ReturnType<typeof setTimeout> | null = null
  private _disposed = false
  private _refreshing = false
  constructor(
    private readonly _context: ReviewContext,
    private readonly _loader: ReviewHistoryLoader
  ) {}
  start() {
    const { mobxUtils, leagueClient, sgp, settings } = this._context
    this._watch = mobxUtils.reaction(
      () =>
        JSON.stringify([
          settings.enabled,
          leagueClient.data.gameflow.phase,
          leagueClient.data.summoner.me?.puuid,
          sgp.state.availability.sgpServerId,
          sgp.state.isTokenReady
        ]),
      () => {
        void this._refresh()
      },
      { fireImmediately: true }
    )
    this._schedule()
  }
  private _schedule() {
    if (this._disposed) return
    this._timer = setTimeout(
      async () => {
        await this._refresh()
        this._schedule()
      },
      5 * 60 * 1000
    )
  }
  private async _refresh() {
    if (this._disposed) return
    try {
      await this._loader.refresh()
      const { settings, leagueClient, sgp, archive } = this._context
      const puuid = leagueClient.data.summoner.me?.puuid,
        serverId = sgp.state.availability.sgpServerId.toUpperCase()
      if (
        this._refreshing ||
        !settings.enabled ||
        !puuid ||
        !serverId ||
        !leagueClient.state.auth ||
        leagueClient.data.gameflow.phase === 'InProgress'
      )
        return
      this._refreshing = true
      try {
        // A small refresh catches end-of-game publication delays. Only the current account and
        // explicitly followed players are polled; opening other reports does not opt them in.
        await this._loader.start(serverId, puuid, 0, 20, true)
        for (const player of await archive.players()) {
          if (this._disposed) break
          if (player.followed && player.serverId === serverId && player.puuid !== puuid)
            await this._loader.start(serverId, player.puuid, 0, 20, true)
        }
      } finally {
        this._refreshing = false
      }
    } catch (error) {
      this._context.logger.warn('Review archive refresh failed', error)
    }
  }
  dispose() {
    this._disposed = true
    this._watch?.()
    if (this._timer) clearTimeout(this._timer)
  }
}
