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
