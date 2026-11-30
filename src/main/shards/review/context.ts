import type { AppCommonMain } from '../app-common'
import type { GameClientMain } from '../game-client'
import type { AkariIpcMain } from '../ipc'
import type { KeyboardShortcutsMain } from '../keyboard-shortcuts'
import type { LeagueClientMain } from '../league-client'
import type { AkariLogger } from '../logger-factory'
import type { MobxUtilsMain } from '../mobx-utils'
import type { SgpMain } from '../sgp'
import type { ReviewAnalysisController } from './analysis-controller'
import type { ReviewArchiveController } from './archive-controller'
import type { ReviewSettings } from './state'

export interface ReviewContext {
  ipc: AkariIpcMain
  leagueClient: LeagueClientMain
  sgp: SgpMain
  gameClient: GameClientMain
  mobxUtils: MobxUtilsMain
  keyboardShortcuts: KeyboardShortcutsMain
  logger: AkariLogger
  appCommon: AppCommonMain
  settings: ReviewSettings
  archive: ReviewArchiveController
  analysis: ReviewAnalysisController
}
