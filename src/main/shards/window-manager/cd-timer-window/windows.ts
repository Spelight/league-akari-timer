import { NATIVE_SUPPORT, nativeInput } from '@main/native'
import { GameClientMain } from '@main/shards/game-client'
import { AkariIpcError } from '@main/shards/ipc'
import { keyboardChatCoordinator } from '@main/utils/keyboard-chat'
import icon from '@resources/LA_ICON.ico?asset&asarUnpack'
import { compareShallow, computed } from 'mobx'
import { z } from 'zod'

import { BaseAkariWindow } from '../base-akari-window'
import type { WindowManagerMainContext } from '../context'
import { CdTimerWindowSettings, CdTimerWindowState } from './state'
import { CdTimerController } from './timer-controller'

export class AkariCdTimerWindow extends BaseAkariWindow<CdTimerWindowState, CdTimerWindowSettings> {
  static readonly NAMESPACE_SUFFIX = 'cd-timer-window'
  static readonly HTML_ENTRY = 'cd-timer-window.html'
  static readonly TITLE = 'Timer'
  static readonly BASE_WIDTH = 100 // 100 for auto resize
  static readonly BASE_HEIGHT = 220 // 220 for 5 players (as default)
  static readonly MIN_WIDTH = 100
  static readonly MIN_HEIGHT = 100

  static readonly ENTER_KEY_CODE = 13
  static readonly ENTER_KEY_INTERNAL_DELAY = 20
  static readonly INPUT_DELAY = 65

  public shortcutTargetId: string
  private readonly _timers: CdTimerController

  private _applyOverlayWindowBehavior() {
    if (!this._window || this._window.isDestroyed()) {
      return
    }

    this._window.setSkipTaskbar(true)
    this._window.setAlwaysOnTop(true, 'screen-saver', 1)
    this._window.setIgnoreMouseEvents(false)
  }

  constructor(_context: WindowManagerMainContext) {
    const state = new CdTimerWindowState()
    const settings = new CdTimerWindowSettings()

    super(_context, AkariCdTimerWindow.NAMESPACE_SUFFIX, state, settings, {
      baseWidth: AkariCdTimerWindow.BASE_WIDTH,
      baseHeight: AkariCdTimerWindow.BASE_HEIGHT,
      minWidth: AkariCdTimerWindow.BASE_WIDTH,
      minHeight: AkariCdTimerWindow.BASE_HEIGHT,
      htmlEntry: AkariCdTimerWindow.HTML_ENTRY,
      rememberPosition: true,
      rememberSize: false,
      repositionWindowIfInvisible: true,
      settingSchema: {
        pinned: {
          default: settings.pinned,
          schema: z.boolean(),
          transform: () => true
        },
        enabled: {
          default: settings.enabled,
          schema: z.boolean(),
          restore: ({ value }) =>
            NATIVE_SUPPORT.nativeInput.available ? (value as boolean) : false,
          transform: ({ value }) => NATIVE_SUPPORT.nativeInput.available && value
        },
        showShortcut: { default: settings.showShortcut, schema: z.string().nullable() },
        timerType: { default: settings.timerType, schema: z.enum(['countdown', 'countup']) },
        remindersEnabled: { default: settings.remindersEnabled, schema: z.boolean() },
        reminderSound: { default: settings.reminderSound, schema: z.boolean() },
        reminderLeadSeconds: {
          default: settings.reminderLeadSeconds,
          schema: z.number().int().min(1).max(60)
        },
        reminderScope: { default: settings.reminderScope, schema: z.enum(['flash', 'summoner']) },
        reportKinds: {
          default: settings.reportKinds,
          schema: z.preprocess(
            (value) => (Array.isArray(value) ? value.filter((kind) => kind !== 'ultimate') : value),
            z.array(z.enum(['flash', 'summoner'])).max(2)
          )
        },
        reverseAdjustmentDirection: {
          default: settings.reverseAdjustmentDirection,
          schema: z.boolean()
        }
      },
      browserWindowOptions: {
        title: AkariCdTimerWindow.TITLE,
        icon: icon,
        show: false,
        frame: false,
        resizable: false,
        focusable: false,
        type: 'panel',
        alwaysOnTop: true,
        maximizable: false,
        minimizable: false,
        fullscreenable: false,
        transparent: true,
        skipTaskbar: true,
        roundedCorners: false,
        hasShadow: false,
        autoHideMenuBar: true,
        backgroundColor: '#00000000',
        webPreferences: {
          backgroundThrottling: false
        },
        titleBarStyle: 'hidden',
        trafficLightPosition: { x: 8, y: 8 }
      }
    })

    this.shortcutTargetId = `${this._namespace}/show`
    this._timers = new CdTimerController(_context, this._namespace, state, settings)
  }

  private _watchCdTimerWindow() {
    if (!this.settings.pinned) {
      this._settingService.set('pinned', true)
    }

    this._mobxUtils.reaction(
      () => this.state.ready,
      (ready) => {
        if (ready) {
          this._applyOverlayWindowBehavior()

          this._window?.on('show', () => {
            this._applyOverlayWindowBehavior()
          })

          this._window?.on('system-context-menu', (event) => {
            event.preventDefault()
          })
        }
      },
      { fireImmediately: true, equals: compareShallow }
    )

    this._mobxUtils.reaction(
      () => [this.settings.enabled, this._windowManager.state.isManagerFinishedInit],
      ([enabled, finishedInit]) => {
        if (!finishedInit) {
          return
        }

        if (enabled && NATIVE_SUPPORT.nativeInput.available) {
          this.createWindow()
        } else {
          this.close(true)
        }
      },
      {
        fireImmediately: true,
        equals: compareShallow,
        delay: 500
      }
    )

    this._mobxUtils.reaction(
      () => this.settings.showShortcut,
      (shortcut) => {
        if (!shortcut) {
          this._logger.debug('Unregister cd-timer window shortcut')
          this._keyboardShortcuts.unregisterByTargetId(this.shortcutTargetId)
          return
        }

        if (!NATIVE_SUPPORT.nativeInput.available) {
          return
        }

        try {
          this._keyboardShortcuts.register(this.shortcutTargetId, shortcut, 'normal', () => {
            if (this.state.show) {
              this.hide()
            } else {
              this.show(true)
            }
          })
        } catch {
          this._logger.warn('Failed to register cd-timer window shortcut')
          this._settingService.set('showShortcut', null)
        }
      },
      { fireImmediately: true }
    )

    const shouldUseCdTimer = computed(() => {
      if (!NATIVE_SUPPORT.nativeInput.available || !this.state.ready || !this.settings.enabled) {
        return false
      }

      const session = this._leagueClient.data.gameflow.session

      if (
        session &&
        session.phase === 'InProgress' &&
        this.state.supportedGameModes.some(
          (mode) => mode.gameMode === session.gameData.queue.gameMode
        )
      ) {
        return true
      }

      return false
    })

    this._mobxUtils.reaction(
      () => shouldUseCdTimer.get(),
      (should) => {
        if (should) {
          this.show(true)
          this._applyOverlayWindowBehavior()
        } else {
          this.hide()
        }
      },
      { fireImmediately: true }
    )

    this._mobxUtils.reaction(
      () => this._gameClient.liveData,
      (data) => this.state.setLiveData(data),
      { fireImmediately: true }
    )
  }

  private _registerIpcHandlers() {
    this._ipc.onCall(this._namespace, 'sendInGame', async (_, text: string) => {
      if (!NATIVE_SUPPORT.nativeInput.available) {
        throw new AkariIpcError('native input not supported', 'NativeInputNotSupported')
      }
      const trimmed = typeof text === 'string' ? text.trim() : ''
      if (!trimmed) return
      const result = await keyboardChatCoordinator.send({
        lines: [trimmed],
        interval: AkariCdTimerWindow.INPUT_DELAY,
        isForeground: () => GameClientMain.isGameClientForeground(),
        input: nativeInput.instance
      })
      if (result === 'busy') throw new AkariIpcError('chat is sending', 'AlreadySending')
      if (result !== 'sent')
        throw new AkariIpcError('game client is not foreground', 'GameClientNotForeground')
    })
  }

  override async onDispose() {
    this._timers.dispose()
    await super.onDispose()
  }

  override async onInit() {
    await super.onInit()

    if (!NATIVE_SUPPORT.nativeInput.available) {
      await this._settingService.set('enabled', false)
      return
    }

    this._registerIpcHandlers()
    this._timers.start()
    this._watchCdTimerWindow()
  }

  override showOrRestore(_inactive = false) {
    super.showOrRestore(true)
    this._applyOverlayWindowBehavior()
  }

  override show(_inactive = false) {
    super.show(true)
    this._applyOverlayWindowBehavior()
  }

  protected override getStatePropKeys() {
    return ['supportedGameModes', 'gameTime', 'liveData', 'timers'] as const
  }

  protected override getSettingPropKeys() {
    return [
      'enabled',
      'remindersEnabled',
      'reminderSound',
      'reminderLeadSeconds',
      'reminderScope',
      'showShortcut',
      'timerType',
      'reverseAdjustmentDirection',
      'reportKinds'
    ] as const
  }
}
