import { expect, it } from 'vitest'

import { type ReminderEntry, TimerReminderTracker } from './reminders'

const settings = { enabled: true, leadSeconds: 15, scope: 'flash' as const }
const entry: ReminderEntry = {
  id: 'ad-f',
  label: 'ad',
  slot: 'f',
  spellId: 4,
  timer: { type: 'countdown', baseTimestamp: 300000, gameTimestamp: 300, cooldown: 300 }
}
it('emits one lead reminder and one ready reminder using game time', () => {
  const tracker = new TimerReminderTracker()
  expect(tracker.sample([entry], 1000, 284, settings)).toEqual([])
  expect(tracker.sample([entry], 1500, 285, settings).map((e) => e.kind)).toEqual(['soon'])
  expect(tracker.sample([entry], 2000, 285, settings)).toEqual([])
  expect(tracker.sample([entry], 2500, 300, settings).map((e) => e.kind)).toEqual(['ready'])
  expect(tracker.sample([entry], 3000, 300, settings)).toEqual([])
})
it('does not replay missed reminders after a disconnect or clock gap', () => {
  const tracker = new TimerReminderTracker()
  tracker.sample([entry], 1000, 280, settings)
  tracker.sample([entry], 1500, null, settings)
  expect(tracker.sample([entry], 2000, 290, settings)).toEqual([])
  expect(tracker.sample([entry], 10000, 301, settings)).toEqual([])
})
it('keeps corrections and pauses from duplicating an already emitted reminder', () => {
  const tracker = new TimerReminderTracker()
  tracker.sample([entry], 1000, 284, settings)
  tracker.sample([entry], 1500, 285, settings)
  tracker.correct(entry.id, 30)
  const corrected = { ...entry, timer: { ...entry.timer, gameTimestamp: 315 } }
  tracker.sample([corrected], 2000, 285, settings)
  expect(tracker.sample([corrected], 2500, 300, settings)).toEqual([])
  tracker.cancel(entry.id)
  expect(tracker.sample([], 3000, 301, settings)).toEqual([])
})
it('obeys disabled and spell scope independently of chat reporting', () => {
  const tracker = new TimerReminderTracker(),
    ignite = { ...entry, id: 'ad-d', spellId: 14, slot: 'd' as const }
  tracker.sample([entry, ignite], 1000, 284, settings)
  expect(tracker.sample([entry, ignite], 1500, 285, { ...settings, enabled: false })).toEqual([])
  expect(tracker.sample([entry, ignite], 2000, 300, settings).map((e) => e.id)).toEqual(['ad-f'])
})
it('reminds for a local countdown when game time has never been available', () => {
  const tracker = new TimerReminderTracker()
  const local = { ...entry, timer: { ...entry.timer, gameTimestamp: null } }
  tracker.sample([local], 284000, null, settings)
  expect(tracker.sample([local], 285000, null, settings).map((r) => r.kind)).toEqual(['soon'])
  for (let now = 286000; now < 300000; now += 1000) tracker.sample([local], now, null, settings)
  expect(tracker.sample([local], 300000, null, settings).map((r) => r.kind)).toEqual(['ready'])
  expect(tracker.sample([local], 300250, null, settings)).toEqual([])
})
it('does not emit false alerts or replay missed thresholds across live clock outages', () => {
  const tracker = new TimerReminderTracker()
  tracker.sample([entry], 284000, 284, settings)
  expect(tracker.sample([entry], 300001, null, settings)).toEqual([])
  expect(tracker.sample([entry], 301000, 286, settings)).toEqual([])
  expect(tracker.sample([entry], 302000, 300, settings).map((r) => r.kind)).toEqual(['ready'])
})
it('does not replay local alerts after sleep or emit alerts for count-up timers', () => {
  const tracker = new TimerReminderTracker()
  const local = { ...entry, timer: { ...entry.timer, gameTimestamp: null } }
  tracker.sample([local], 284000, null, settings)
  expect(tracker.sample([local], 305000, null, settings)).toEqual([])
  tracker.reset()
  const countup = { ...local, timer: { ...local.timer, type: 'countup' as const } }
  tracker.sample([countup], 299000, null, settings)
  expect(tracker.sample([countup], 300000, null, settings)).toEqual([])
})
it('merges simultaneous eligible timers and does not alert after cancellation', () => {
  const tracker = new TimerReminderTracker()
  const second = { ...entry, id: 'sup-d', label: 'sup', slot: 'd' as const, spellId: 14 }
  const all = { ...settings, scope: 'summoner' as const }
  tracker.sample([entry, second], 1000, 284, all)
  expect(tracker.sample([entry, second], 1500, 285, all).map((r) => r.id)).toEqual([
    'ad-f',
    'sup-d'
  ])
  tracker.cancel(entry.id)
  expect(tracker.sample([second], 2000, 300, all).map((r) => r.id)).toEqual(['sup-d'])
})
