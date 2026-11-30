import { gameTimeNow } from '@shared/cd-timer'
import { type Bookmark, REVIEW_NAMESPACE } from '@shared/review/types'
import { randomUUID } from 'node:crypto'

import { GameClientMain } from '../game-client'
import type { ReviewContext } from './context'

export const BOOKMARK_SHORTCUT_TARGET = `${REVIEW_NAMESPACE}/bookmark`
export class ReviewBookmarkController {
  private _watch: (() => void) | null = null
  private _pending = false
  private _lastRecorded = 0
  private _disposed = false
  constructor(private readonly _context: ReviewContext) {}
  start() {
    const { settings, keyboardShortcuts, mobxUtils, logger } = this._context
    this._watch = mobxUtils.reaction(
      () => `${settings.bookmarkEnabled}:${settings.bookmarkShortcut}`,
      () => {
        keyboardShortcuts.unregisterByTargetId(BOOKMARK_SHORTCUT_TARGET)
        if (settings.bookmarkEnabled && settings.bookmarkShortcut) {
          try {
            keyboardShortcuts.register(
              BOOKMARK_SHORTCUT_TARGET,
              settings.bookmarkShortcut,
              'normal',
              () => {
                void this.record()
              }
            )
          } catch (error) {
            logger.warn('Bookmark shortcut unavailable', error)
          }
        }
      },
      { fireImmediately: true }
    )
  }
  async record() {
    const { leagueClient, sgp, settings, gameClient, archive, ipc, logger } = this._context
    if (
      this._disposed ||
      this._pending ||
      !settings.bookmarkEnabled ||
      Date.now() - this._lastRecorded < 1000 ||
      leagueClient.data.gameflow.phase !== 'InProgress'
    )
      return false
    const gameId = leagueClient.data.gameflow.session?.gameData.gameId,
      puuid = leagueClient.data.summoner.me?.puuid,
      serverId = sgp.state.availability.sgpServerId
    if (!gameId || !puuid || !serverId) return false
    this._pending = true
    try {
      if (
        !(await GameClientMain.isGameClientForeground()) ||
        this._disposed ||
        !settings.bookmarkEnabled ||
        gameId !== leagueClient.data.gameflow.session?.gameData.gameId ||
        puuid !== leagueClient.data.summoner.me?.puuid ||
        serverId !== sgp.state.availability.sgpServerId ||
        leagueClient.data.gameflow.phase !== 'InProgress'
      )
        return false
      const gameTime = gameTimeNow(gameClient.liveData, Date.now())
      const bookmark: Bookmark = {
        id: randomUUID(),
        serverId: serverId.toUpperCase(),
        gameId,
        puuid,
        gameTime,
        createdAt: Date.now(),
        clock: gameTime === null ? 'uncertain' : 'exact'
      }
      await archive.saveBookmark(bookmark)
      this._lastRecorded = Date.now()
      ipc.sendEvent(REVIEW_NAMESPACE, 'bookmark-created', bookmark)
      ipc.sendEvent(REVIEW_NAMESPACE, 'archive-changed')
      return true
    } catch (error) {
      logger.warn('Could not save match bookmark', error)
      return false
    } finally {
      this._pending = false
    }
  }
  dispose() {
    this._disposed = true
    this._watch?.()
    this._context.keyboardShortcuts.unregisterByTargetId(BOOKMARK_SHORTCUT_TARGET)
  }
}
