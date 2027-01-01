import assert from 'node:assert/strict'
import test from 'node:test'
import { createActivity } from '../src/analytics-time.ts'

test('focused time excludes background and idle can overlap an open menu across flushes', () => {
  const events = []
  const timer = createActivity(0, false, (...args) => events.push(args))
  timer.focus(10_000, true)
  timer.observe(11_000, { event_type: 'menu_opened', properties: { menu: 'settings' } })
  timer.input(15_000)
  timer.flush(70_000)
  timer.focus(71_000, true)
  timer.input(77_000)
  timer.focus(80_000, false)
  timer.flush(120_000)
  timer.flush(180_000)
  timer.focus(200_000, true)
  timer.close(202_000, 'settings')
  timer.close(202_500, 'settings')
  timer.flush(203_000)
  assert.deepEqual(events, [
    ['session_activity', { focusedMs: 60_000, interfaceMs: 59_000, idleMs: 0 }],
    ['session_activity', { focusedMs: 10_000, interfaceMs: 10_000, idleMs: 2000 }],
    ['menu_closed', { menu: 'settings', focusedMs: 71_000 }],
    ['session_activity', { focusedMs: 3000, interfaceMs: 2000, idleMs: 0 }],
  ])
})

test('the points shortcut opens one Journal and only time in Upgrades counts toward its lesson', () => {
  const events = []
  const timer = createActivity(0, true, (...args) => events.push(args))
  const observe = (now, event_type, properties) => timer.observe(now, { event_type, properties })
  observe(0, 'lesson_started', { lesson: 'upgrade' })
  observe(0, 'menu_opened', { menu: 'journal' })
  observe(0, 'journal_tab_selected', { tab: 'upgrades' })
  assert.equal(timer.screen(), 'upgrades')
  observe(1000, 'journal_tab_selected', { tab: 'kingdom' })
  assert.equal(timer.screen(), 'kingdom')
  observe(3000, 'journal_tab_selected', { tab: 'upgrades' })
  observe(4000, 'lesson_completed', { lesson: 'upgrade' })
  timer.close(5000, 'journal')
  observe(6000, 'menu_opened', { menu: 'journal' })
  assert.equal(timer.screen(), 'journal')
  assert.deepEqual(events, [
    ['lesson_timing', { lesson: 'upgrade', focusedMs: 4000, otherScreenMs: 2000, idleMs: 0 }],
    ['menu_closed', { menu: 'journal', focusedMs: 5000 }],
  ])
})

test('quest timing separates a Bestiary detour and attributes nested menus only once', () => {
  const events = []
  const timer = createActivity(0, true, (...args) => events.push(args))
  const observe = (now, event_type, properties) => timer.observe(now, { event_type, properties })
  observe(0, 'menu_opened', { menu: 'journal' })
  observe(0, 'lesson_started', { lesson: 'starQuest' })
  observe(7000, 'journal_tab_selected', { tab: 'bestiary' })
  observe(8000, 'menu_opened', { menu: 'handbook' })
  assert.equal(timer.screen(), 'handbook')
  timer.close(10_000, 'handbook')
  assert.equal(timer.screen(), 'bestiary')
  observe(63_000, 'journal_tab_selected', { tab: 'quests' })
  timer.input(64_000)
  observe(70_000, 'lesson_completed', { lesson: 'starQuest' })
  observe(70_000, 'lesson_started', { lesson: 'closeJournal' })
  observe(70_500, 'lesson_skipped', { lesson: 'draw' })
  observe(71_000, 'lesson_skipped', { lesson: 'closeJournal' })
  timer.close(72_000, 'journal')
  assert.equal(timer.screen(), undefined)
  timer.flush(72_000)
  assert.deepEqual(events, [
    ['menu_closed', { menu: 'handbook', focusedMs: 2000 }],
    ['lesson_timing', { lesson: 'starQuest', focusedMs: 70_000, otherScreenMs: 56_000, idleMs: 4000 }],
    ['lesson_timing', { lesson: 'closeJournal', focusedMs: 1000, otherScreenMs: 0, idleMs: 0 }],
    ['menu_closed', { menu: 'journal', focusedMs: 70_000 }],
    ['session_activity', { focusedMs: 72_000, interfaceMs: 72_000, idleMs: 4000 }],
  ])
})
