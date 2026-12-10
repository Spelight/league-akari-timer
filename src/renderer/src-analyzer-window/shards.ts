import { createManager } from '@renderer-shared/shards'
import { AkariIpcRenderer } from '@renderer-shared/shards/ipc'
import { AkariProtocolRenderer } from '@renderer-shared/shards/akari-protocol'
import { AppCommonRenderer } from '@renderer-shared/shards/app-common'
import { LeagueClientRenderer } from '@renderer-shared/shards/league-client'
import { LoggerRenderer } from '@renderer-shared/shards/logger'
import { PiniaMobxUtilsRenderer } from '@renderer-shared/shards/pinia-mobx-utils'
import { SettingUtilsRenderer } from '@renderer-shared/shards/setting-utils'
import { SetupInAppScopeRenderer } from '@renderer-shared/shards/setup-in-app-scope'
import { SgpRenderer } from '@renderer-shared/shards/sgp'

export const manager = createManager()
for (const shard of [
  AkariIpcRenderer,
  AkariProtocolRenderer,
  AppCommonRenderer,
  LoggerRenderer,
  PiniaMobxUtilsRenderer,
  SettingUtilsRenderer,
  SetupInAppScopeRenderer,
  SgpRenderer
])
  manager.use(shard)
manager.use(LeagueClientRenderer, {
  subscribeState: {
    gameData: true,
    summoner: true,
    gameflow: false,
    champSelect: false,
    chat: false,
    matchmaking: false,
    lobby: false,
    login: false,
    honor: false
  }
})
