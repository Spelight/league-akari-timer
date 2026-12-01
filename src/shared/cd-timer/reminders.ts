import { type SpellTimer, timerBaseTimestamp } from './index'

export interface ReminderEntry {
  id: string
  label: string
  slot: 'd' | 'f'
  spellId: number
  timer: SpellTimer
}
export interface TimerReminder {
  id: string
  label: string
  slot: 'd' | 'f'
  kind: 'soon' | 'ready'
}
export class TimerReminderTracker {
  private _states = new Map<string, { remaining: number; soon: boolean; ready: boolean }>()
  private _lastSample: number | null = null
  private _hadGameTime = false
  reset() {
    this._states.clear()
    this._lastSample = null
    this._hadGameTime = false
  }
  cancel(id: string) {
    this._states.delete(id)
  }
  correct(id: string, remaining: number) {
    const state = this._states.get(id)
    if (state) state.remaining = remaining
  }
  sample(
    entries: ReminderEntry[],
    now: number,
    gameTime: number | null,
    settings: { enabled: boolean; leadSeconds: number; scope: 'flash' | 'summoner' }
  ): TimerReminder[] {
    // Never issue a burst of stale notifications after reconnecting or resuming a suspended PC.
    const continuous =
      this._lastSample !== null && now >= this._lastSample && now - this._lastSample < 3000
    const gameContinuous = continuous && this._hadGameTime && gameTime !== null
    this._lastSample = now
    this._hadGameTime = gameTime !== null
    const active = new Set(entries.map((e) => e.id))
    for (const id of this._states.keys()) if (!active.has(id)) this._states.delete(id)
    const result: TimerReminder[] = []
    for (const entry of entries) {
      if (entry.timer.type !== 'countdown') continue
      // A timer started without a live clock uses wall time. A game-anchored timer waits
      // for fresh samples during an outage, so pauses/reconnects cannot trigger a false alert.
      const usesGameTime = entry.timer.gameTimestamp !== null
      if (usesGameTime && gameTime === null) continue
      const remaining = (timerBaseTimestamp(entry.timer, gameTime, now) - now) / 1000
      const previous = this._states.get(entry.id)
      const state = previous ?? {
        remaining,
        soon: remaining <= settings.leadSeconds,
        ready: remaining <= 0
      }
      const selected = settings.enabled && (settings.scope === 'summoner' || entry.spellId === 4)
      if (previous && (usesGameTime ? gameContinuous : continuous) && selected) {
        if (!state.ready && state.remaining > 0 && remaining <= 0) {
          result.push({ id: entry.id, label: entry.label, slot: entry.slot, kind: 'ready' })
          state.ready = true
          state.soon = true
        } else if (
          !state.soon &&
          state.remaining > settings.leadSeconds &&
          remaining <= settings.leadSeconds &&
          remaining > 0
        ) {
          result.push({ id: entry.id, label: entry.label, slot: entry.slot, kind: 'soon' })
          state.soon = true
        }
      }
      if (remaining <= 0) state.ready = true
      if (remaining <= settings.leadSeconds) state.soon = true
      state.remaining = remaining
      this._states.set(entry.id, state)
    }
    return result
  }
}
