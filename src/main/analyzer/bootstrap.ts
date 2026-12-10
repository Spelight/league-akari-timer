import '@main/i18n'
import { readBaseConfig, writeBaseConfig } from '@main/bootstrap/base-config'
import { initAppLogger } from '@main/logger'
import { initializeNativeRuntime } from '@main/native'
import { AkariApiMain } from '@main/shards/akari-api'
import { AkariProtocolMain } from '@main/shards/akari-protocol'
import { AppCommonMain } from '@main/shards/app-common'
import { AkariIpcMain } from '@main/shards/ipc'
import { LeagueClientMain } from '@main/shards/league-client'
import { LeagueClientUxMain } from '@main/shards/league-client-ux'
import { LoggerFactoryMain } from '@main/shards/logger-factory'
import { MobxUtilsMain } from '@main/shards/mobx-utils'
import { NetworkMain } from '@main/shards/network'
import { PlayerStrengthMain } from '@main/shards/player-strength'
import { SettingFactoryMain } from '@main/shards/setting-factory'
import { SgpMain } from '@main/shards/sgp'
import { StorageMain } from '@main/shards/storage'
import { AkariManager } from '@shared/akari-shard'
import { app, BrowserWindow, dialog, shell } from 'electron'
import { configure } from 'mobx'
import EventEmitter from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { AnalyzerWorkspaceMain } from './workspace'

export function bootstrapAnalyzer() {
  fs.mkdirSync(app.getPath('userData'), { recursive: true })
  const baseConfig = readBaseConfig()
  if (baseConfig?.disableHardwareAcceleration) app.disableHardwareAcceleration()
  const { logger, filename, getLevel, setLevel } = initAppLogger(baseConfig?.logLevel)
  const manager = new AkariManager()
  const events = new EventEmitter()
  configure({ enforceActions: 'observed' })
  AkariProtocolMain.register()
  const native = initializeNativeRuntime(false)
  Object.assign(manager.global, {
    logger,
    logFilename: filename,
    events,
    baseConfig: { value: baseConfig, write: writeBaseConfig },
    isElevated: native.isElevated,
    platform: process.platform,
    version: app.getVersion(),
    isWindows11_22H2_OrHigher: false,
    isReadyToQuit: false,
    startupDeepLink: null,
    quit: () => app.quit(),
    restart: () => {
      app.relaunch()
      app.quit()
    },
    getLogLevel: getLevel,
    setLogLevel: (level: string) => {
      setLevel(level)
      writeBaseConfig({ logLevel: level })
      events.emit('log-level-changed', level)
    }
  })
  for (const shard of [
    AkariIpcMain,
    LoggerFactoryMain,
    MobxUtilsMain,
    StorageMain,
    SettingFactoryMain,
    AkariProtocolMain,
    AppCommonMain,
    NetworkMain,
    LeagueClientUxMain,
    LeagueClientMain,
    AkariApiMain,
    SgpMain,
    PlayerStrengthMain,
    AnalyzerWorkspaceMain
  ])
    manager.use(shard)
  let window: BrowserWindow | null = null
  let disposed = false
  const focus = () => {
    if (window?.isMinimized()) window.restore()
    window?.show()
    window?.focus()
  }
  app.on('second-instance', focus)
  app.on('activate', focus)
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', () => {
    manager.global.isReadyToQuit = true
  })
  app.on('will-quit', (event) => {
    if (disposed) return
    event.preventDefault()
    void manager
      .dispose()
      .catch((error) => logger.error(String(error)))
      .finally(() => {
        disposed = true
        events.removeAllListeners()
        logger.on('finish', () => app.exit())
        logger.end()
      })
  })
  process.on('unhandledRejection', (error) => logger.error(String(error)))
  void app
    .whenReady()
    .then(async () => {
      await manager.setup()
      ;(manager.getInstance(AkariProtocolMain) as AkariProtocolMain).registerPartition('')
      logger.info({
        namespace: 'analyzer',
        message: `Akari Analyzer ${app.getVersion()}; native input disabled; ${manager._getInitializationReport().order.map(String).join(', ')}`
      })
      window = new BrowserWindow({
        width: 1440,
        height: 960,
        minWidth: 900,
        minHeight: 650,
        show: false,
        title: 'Akari Analyzer',
        autoHideMenuBar: true,
        backgroundColor: '#15171c',
        icon: path.join(__dirname, '../../resources/LA_ICON.ico'),
        webPreferences: {
          preload: path.join(__dirname, '../preload/index.js'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false
        }
      })
      window.setMenu(null)
      window.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
        return { action: 'deny' }
      })
      window.webContents.on('will-navigate', (event) => event.preventDefault())
      window.once('ready-to-show', focus)
      if (process.env.ELECTRON_RENDERER_URL && !app.isPackaged)
        await window.loadURL(`${process.env.ELECTRON_RENDERER_URL}/analyzer-window.html`)
      else await window.loadFile(path.join(__dirname, '../renderer/analyzer-window.html'))
    })
    .catch((error) => {
      logger.error(String(error))
      dialog.showErrorBox('Akari Analyzer', String(error))
      app.quit()
    })
}
