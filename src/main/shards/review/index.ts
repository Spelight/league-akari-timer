import { type IAkariShardInitDispose, Shard } from '@shared/akari-shard'
import { REVIEW_NAMESPACE } from '@shared/review/types'
import { isSupportedShortcutId } from '@shared/utils/keyboard-shortcuts'
import { z } from 'zod'

import { AppCommonMain } from '../app-common'
import { GameClientMain } from '../game-client'
import { AkariIpcMain } from '../ipc'
import { KeyboardShortcutsMain } from '../keyboard-shortcuts'
import { LeagueClientMain } from '../league-client'
import { LoggerFactoryMain } from '../logger-factory'
import { MobxUtilsMain } from '../mobx-utils'
import { SettingFactoryMain } from '../setting-factory'
import type { SetterSettingService } from '../setting-factory/setter-setting-service'
import { SgpMain } from '../sgp'
import { StorageMain } from '../storage'
import { ReviewAnalysisController } from './analysis-controller'
import { ReviewArchiveController } from './archive-controller'
import { BOOKMARK_SHORTCUT_TARGET, ReviewBookmarkController } from './bookmark-controller'
import type { ReviewContext } from './context'
import { ReviewHistoryLoader } from './history-loader'
import { ReviewIpcHandlers } from './ipc-handlers'
import { ReviewLifecycleController } from './lifecycle-controller'
import { ReviewReportController } from './report-controller'
import { ReviewSettings } from './state'

@Shard(ReviewMain.id)
export class ReviewMain implements IAkariShardInitDispose {
  static readonly id = REVIEW_NAMESPACE
  readonly settings = new ReviewSettings()
  private readonly _context: ReviewContext
  private readonly _settings: SetterSettingService
  private readonly _analysis = new ReviewAnalysisController()
  private readonly _loader: ReviewHistoryLoader
  private readonly _ipcHandlers: ReviewIpcHandlers
  private readonly _lifecycle: ReviewLifecycleController
  private readonly _bookmarks: ReviewBookmarkController
  constructor(
    ipc: AkariIpcMain,
    leagueClient: LeagueClientMain,
    sgp: SgpMain,
    gameClient: GameClientMain,
    mobxUtils: MobxUtilsMain,
    keyboardShortcuts: KeyboardShortcutsMain,
    loggerFactory: LoggerFactoryMain,
    appCommon: AppCommonMain,
    storage: StorageMain,
    settingFactory: SettingFactoryMain
  ) {
    const archive = new ReviewArchiveController(storage.dataSource, this._analysis)
    this._context = {
      ipc,
      leagueClient,
      sgp,
      gameClient,
      mobxUtils,
      keyboardShortcuts,
      logger: loggerFactory.create(ReviewMain.id),
      appCommon,
      settings: this.settings,
      archive,
      analysis: this._analysis
    }
    this._settings = settingFactory.register(
      ReviewMain.id,
      {
        enabled: { default: this.settings.enabled, schema: z.boolean() },
        bookmarkEnabled: { default: this.settings.bookmarkEnabled, schema: z.boolean() },
        bookmarkShortcut: {
          default: this.settings.bookmarkShortcut,
          schema: z.string().refine(isSupportedShortcutId).nullable(),
          sideEffect: ({ value }) => {
            const existing = value ? keyboardShortcuts.getRegistration(value) : null
            if (existing && existing.targetId !== BOOKMARK_SHORTCUT_TARGET)
              throw new Error('Shortcut already in use')
          }
        },
        cacheLimitMb: {
          default: this.settings.cacheLimitMb,
          schema: z.number().int().min(128).max(16384)
        }
      },
      this.settings
    )
    const reports = new ReviewReportController(this._context)
    this._loader = new ReviewHistoryLoader(this._context, (key) =>
      reports.get(key, { count: 20, days: 90, sameChampion: true }, appCommon.settings.locale)
    )
    this._lifecycle = new ReviewLifecycleController(this._context, this._loader)
    this._bookmarks = new ReviewBookmarkController(this._context)
    this._ipcHandlers = new ReviewIpcHandlers(this._context, this._loader, reports)
  }
  async onInit() {
    await this._settings.applyToState()
    const { mobxUtils } = this._context
    mobxUtils.propSync(ReviewMain.id, 'settings', this.settings, [
      'enabled',
      'bookmarkEnabled',
      'bookmarkShortcut',
      'cacheLimitMb'
    ])
    this._ipcHandlers.register()
    this._lifecycle.start()
    this._bookmarks.start()
  }
  async onDispose() {
    this._bookmarks.dispose()
    this._lifecycle.dispose()
    await this._loader.dispose()
    await this._context.archive.drain()
    this._analysis.dispose()
  }
}
