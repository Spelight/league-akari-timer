import type { TimerReminder } from '@shared/cd-timer/reminders'
import { BrowserWindow, screen } from 'electron'

import type { WindowManagerMainContext } from '../context'
import type { CdTimerWindowSettings, CdTimerWindowState } from './state'

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!
  )

/** A separate, click-through overlay survives a hidden timer and does not depend on OS toasts. */
export class CdTimerReminderController {
  private _window: BrowserWindow | null = null
  private _hideTimer: ReturnType<typeof setTimeout> | null = null
  private _generation = 0
  private readonly _pending = new Map<string, TimerReminder>()

  constructor(
    private readonly _context: WindowManagerMainContext,
    private readonly _state: CdTimerWindowState,
    private readonly _settings: CdTimerWindowSettings
  ) {}

  async show(reminders: TimerReminder[], preview = false) {
    if (process.platform !== 'win32' || (!preview && !this._settings.remindersEnabled)) return
    const generation = ++this._generation
    if (this._hideTimer) clearTimeout(this._hideTimer)
    for (const reminder of reminders) this._pending.set(reminder.id, reminder)
    const zh = this._context.appCommon.settings.locale.startsWith('zh')
    const title = preview
      ? zh
        ? '技能提醒预览'
        : 'Cooldown reminder preview'
      : zh
        ? '技能计时提醒'
        : 'Cooldown reminder'
    const lines = [...this._pending.values()].slice(-10).map((reminder) => {
      const status =
        reminder.kind === 'ready'
          ? zh
            ? '计时已到'
            : 'Timer complete'
          : zh
            ? `约 ${this._settings.reminderLeadSeconds} 秒后转好`
            : `Ready in about ${this._settings.reminderLeadSeconds}s`
      return `<div class="row"><strong>${escapeHtml(reminder.label)} <span>${reminder.slot.toUpperCase()}</span></strong><span>${status}</span></div>`
    })
    const display = this._state.trackedBounds
      ? screen.getDisplayMatching(this._state.trackedBounds)
      : screen.getPrimaryDisplay()
    const area = display.workArea
    const width = Math.min(380, area.width)
    const height = Math.min(76 + lines.length * 32, area.height)
    if (!this._window || this._window.isDestroyed()) {
      this._window = new BrowserWindow({
        title: 'League Akari · Cooldown reminder',
        width,
        height,
        show: false,
        frame: false,
        transparent: true,
        resizable: false,
        focusable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        hasShadow: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          backgroundThrottling: false,
          autoplayPolicy: 'no-user-gesture-required'
        }
      })
      this._window.setIgnoreMouseEvents(true, { forward: true })
      this._window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      this._window.webContents.on('will-navigate', (event) => event.preventDefault())
    }
    const window = this._window
    window.setBounds({
      width,
      height,
      x: Math.round(area.x + (area.width - width) / 2),
      y: Math.min(area.y + 64, area.y + area.height - height)
    })
    const html = `<!doctype html><html lang="${zh ? 'zh-CN' : 'en'}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>
      *{box-sizing:border-box}body{margin:0;padding:8px;font-family:'Segoe UI','Microsoft YaHei',sans-serif;color:#f2f4f5;background:transparent;user-select:none}
      main{padding:14px 18px;background:#171c22;border:1px solid #52616b;border-radius:12px}
      h1{margin:0 0 8px;font-size:12px;font-weight:500;color:#b8c5cd;line-height:20px}
      .row{display:flex;justify-content:space-between;align-items:center;gap:16px;min-height:32px;font-size:14px;line-height:24px}
      strong{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#6bd6c4;font-size:16px;font-weight:600}.row>span{flex-shrink:0}strong span{color:#f2f4f5;margin-left:8px}
    </style></head><body><main role="status"><h1>${title}</h1>${lines.join('')}</main></body></html>`
    try {
      await window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
      if (generation !== this._generation || window.isDestroyed()) return
      window.setAlwaysOnTop(true, 'screen-saver', 1)
      window.showInactive()
      this._hideTimer = setTimeout(() => this.clear(), 5000)
      if (this._settings.reminderSound) {
        // Generate a short local tone; no system notification permissions or remote audio.
        await window.webContents.executeJavaScript(`(() => {
          const audio = new AudioContext(); const oscillator = audio.createOscillator(); const gain = audio.createGain();
          oscillator.connect(gain); gain.connect(audio.destination); oscillator.frequency.value = 880;
          gain.gain.setValueAtTime(0, audio.currentTime); gain.gain.linearRampToValueAtTime(0.12, audio.currentTime + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.3);
          oscillator.start(); oscillator.stop(audio.currentTime + 0.32); oscillator.onended = () => audio.close();
          return audio.resume();
        })()`)
      }
    } catch (error) {
      if (generation === this._generation) {
        this._context.logger.warn('Failed to display cooldown reminder', error)
        this.clear()
      }
    }
  }

  clear() {
    ++this._generation
    if (this._hideTimer) clearTimeout(this._hideTimer)
    this._hideTimer = null
    this._pending.clear()
    if (this._window && !this._window.isDestroyed()) this._window.hide()
  }

  dispose() {
    this.clear()
    this._window?.destroy()
    this._window = null
  }
}
