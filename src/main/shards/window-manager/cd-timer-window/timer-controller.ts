import {
  type TimerRow,
  cooldownSeconds,
  createSpellTimer,
  gameTimeNow,
  timerBaseTimestamp
} from '@shared/cd-timer'
import { TimerReminderTracker } from '@shared/cd-timer/reminders'
import { z } from 'zod'

import type { WindowManagerMainContext } from '../context'
import type { CdTimerWindowSettings, CdTimerWindowState } from './state'
import { CdTimerReminderController } from './reminder-controller'

const rowSchema = z.object({
  id: z.string().min(1).max(200),
  label: z.string().max(100),
  position: z.string().max(30),
  championId: z.number().nullable(),
  spell1Id: z.number().int().nonnegative(),
  spell2Id: z.number().int().nonnegative()
})
export class CdTimerController {
  private readonly _reminders = new TimerReminderTracker()
  private readonly _reminderOverlay: CdTimerReminderController
  private readonly _rows = new Map<string, { row: TimerRow; slot: 'd' | 'f' }>()
  private _clock: ReturnType<typeof setInterval> | null = null
  private readonly _disposers: (() => void)[] = []
  constructor(
    private readonly _context: WindowManagerMainContext,
    private readonly _namespace: string,
    private readonly _state: CdTimerWindowState,
    private readonly _settings: CdTimerWindowSettings
  ) {
    this._reminderOverlay = new CdTimerReminderController(_context, _state, _settings)
  }
  start() {
    const { ipc, mobxUtils, leagueClient, gameClient } = this._context
    ipc.onCall(this._namespace, 'previewReminder', () =>
      this._reminderOverlay.show([{ id: 'preview', label: 'ad', slot: 'f', kind: 'ready' }], true)
    )
    ipc.onCall(this._namespace, 'toggleTimer', (_, row, slot) =>
      this._toggle(rowSchema.parse(row), z.enum(['d', 'f']).parse(slot))
    )
    ipc.onCall(this._namespace, 'adjustTimer', (_, id, delta) =>
      this._adjust(
        z.string().max(300).parse(id),
        z.number().finite().min(-10000).max(10000).parse(delta)
      )
    )
    ipc.onCall(this._namespace, 'updateTimerLabels', (_, rows) => {
      for (const row of z.array(rowSchema).max(10).parse(rows))
        for (const entry of this._rows.values()) if (entry.row.id === row.id) entry.row = row
    })
    this._disposers.push(
      mobxUtils.reaction(
        () =>
          JSON.stringify([
            leagueClient.data.gameflow.session?.gameData.gameId,
            leagueClient.data.gameflow.phase === 'InProgress',
            leagueClient.data.summoner.me?.puuid,
            this._settings.timerType
          ]),
        () => {
          this._state.setTimers({})
          this._rows.clear()
          this._reminders.reset()
          this._reminderOverlay.clear()
        }
      )
    )
    this._disposers.push(
      mobxUtils.reaction(
        () => this._settings.remindersEnabled,
        (enabled) => {
          if (!enabled) this._reminderOverlay.clear()
        }
      )
    )
    this._disposers.push(
      mobxUtils.reaction(
        () => gameClient.liveData,
        (data) => {
          if (!data) return
          const now = Date.now()
          this._state.setTimers(
            Object.fromEntries(
              Object.entries(this._state.timers).map(([id, timer]) => [
                id,
                timer.gameTimestamp === null
                  ? { ...timer, gameTimestamp: data.gameTime + (timer.baseTimestamp - now) / 1000 }
                  : { ...timer, baseTimestamp: now + (timer.gameTimestamp - data.gameTime) * 1000 }
              ])
            )
          )
        }
      )
    )
    this._clock = setInterval(() => this._notify(), 250)
  }
  private _toggle(row: TimerRow, slot: 'd' | 'f') {
    const { leagueClient, gameClient } = this._context
    if (leagueClient.data.gameflow.phase !== 'InProgress') throw new Error('No active game')
    const spellId = slot === 'd' ? row.spell1Id : row.spell2Id,
      id = [row.id, slot, spellId].join('-'),
      now = Date.now(),
      gameTime = gameTimeNow(gameClient.liveData, now)
    const existing = this._state.timers[id],
      timers = { ...this._state.timers }
    this._reminders.cancel(id)
    if (
      existing &&
      (existing.type === 'countup' || timerBaseTimestamp(existing, gameTime, now) > now)
    ) {
      delete timers[id]
      this._rows.delete(id)
      this._state.setTimers(timers)
      return
    }
    const mode =
      gameClient.liveData?.gameMode || leagueClient.data.gameflow.session?.gameData.queue.gameMode
    const haste = this._state.supportedGameModes.find((m) => m.gameMode === mode)?.abilityHaste ?? 0
    const cooldown = cooldownSeconds(
      spellId,
      leagueClient.data.gameData.summonerSpells[spellId]?.cooldown,
      haste
    )
    const timer = createSpellTimer(this._settings.timerType, cooldown, now, gameTime)
    if (!spellId || !timer) throw new Error('Summoner spell cooldown unavailable')
    timers[id] = timer
    this._rows.set(id, { row, slot })
    this._state.setTimers(timers)
  }
  private _adjust(id: string, delta: number) {
    const timer = this._state.timers[id]
    if (!timer) return
    const now = Date.now(),
      gameTime = gameTimeNow(this._context.gameClient.liveData, now),
      base = timerBaseTimestamp(timer, gameTime, now)
    const deltaMs = delta * (this._settings.reverseAdjustmentDirection ? -50 : 50)
    const target =
      timer.type === 'countdown' ? Math.max(now, base + deltaMs) : Math.min(now, base + deltaMs)
    this._state.setTimers({
      ...this._state.timers,
      [id]: {
        ...timer,
        baseTimestamp: timer.baseTimestamp + target - base,
        gameTimestamp:
          timer.gameTimestamp === null ? null : timer.gameTimestamp + (target - base) / 1000
      }
    })
    this._reminders.correct(id, (target - now) / 1000)
  }
  private _notify() {
    const now = Date.now(),
      gameTime = gameTimeNow(this._context.gameClient.liveData, now)
    const reminders = this._reminders.sample(
      [...this._rows.entries()].flatMap(([id, { row, slot }]) =>
        this._state.timers[id]
          ? [
              {
                id,
                label: row.label,
                slot,
                spellId: slot === 'd' ? row.spell1Id : row.spell2Id,
                timer: this._state.timers[id]
              }
            ]
          : []
      ),
      now,
      gameTime,
      {
        enabled: this._settings.remindersEnabled,
        leadSeconds: this._settings.reminderLeadSeconds,
        scope: this._settings.reminderScope
      }
    )
    if (!reminders.length) return
    this._context.ipc.sendEvent(this._namespace, 'timer-reminder', reminders)
    void this._reminderOverlay.show(reminders)
  }
  dispose() {
    if (this._clock) clearInterval(this._clock)
    this._disposers.forEach((dispose) => dispose())
    this._reminders.reset()
    this._reminderOverlay.dispose()
  }
}
