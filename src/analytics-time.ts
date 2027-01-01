import type { Fact, track } from './analytics.ts'
import type { MenuName, TrackArgs } from './analytics-schema.ts'
import type { JournalTab } from './journal-tabs.ts'

type Timing = Extract<TrackArgs, ['lesson_timing', object]>[1]
const idleDelay = 60_000

function expectedMenu(lesson: Timing['lesson']) {
  if (lesson === 'upgrade' || lesson === 'closeUpgrades') return 'upgrades'
  if (lesson === 'openJournal' || lesson === 'starQuest' || lesson === 'closeJournal') return 'journal'
}

export function createActivity(now: number, focused: boolean, emit: typeof track) {
  let last = Math.round(now)
  let idleAt = last + idleDelay
  let focusedMs = 0
  let interfaceMs = 0
  let idleMs = 0
  let timing: Timing | undefined
  const menus: { menu: MenuName, focusedMs: number }[] = []
  let tab: JournalTab = 'quests'

  function screen() {
    const menu = menus.at(-1)?.menu
    return menu === 'journal' && tab !== 'quests' ? tab : menu
  }

  function advance(time: number) {
    const previous = last
    last = Math.round(time)
    if (!focused || last === previous) return
    const elapsed = last - previous
    const idle = Math.max(0, last - Math.max(previous, idleAt))
    focusedMs += elapsed
    idleMs += idle
    const top = menus.at(-1)
    if (top) {
      interfaceMs += elapsed
      top.focusedMs += elapsed
    }
    if (timing) {
      timing.focusedMs += elapsed
      timing.idleMs += idle
      if (top && screen() !== expectedMenu(timing.lesson)) timing.otherScreenMs += elapsed
    }
  }

  function focus(time: number, active: boolean) {
    if (focused === active) return
    advance(time)
    focused = active
    if (focused) idleAt = last + idleDelay
  }

  function input(time: number) {
    if (!focused) return
    const now = Math.round(time)
    if (now > idleAt) advance(now)
    idleAt = now + idleDelay
  }

  function observe(time: number, { event_type, properties }: Pick<Fact, 'event_type' | 'properties'>) {
    if (event_type === 'menu_opened' && 'menu' in properties) {
      const { menu } = properties
      if (menus.some(entry => entry.menu === menu)) return
      advance(time)
      if (menu === 'journal') tab = 'quests'
      menus.push({ menu, focusedMs: 0 })
    } else if (event_type === 'journal_tab_selected' && 'tab' in properties) {
      advance(time)
      tab = properties.tab
    } else if ('lesson' in properties && properties.lesson !== 'none') {
      const { lesson } = properties
      if (event_type === 'lesson_started' && timing?.lesson !== lesson) {
        advance(time)
        timing = { lesson, focusedMs: 0, otherScreenMs: 0, idleMs: 0 }
      } else if ((event_type === 'lesson_completed' || event_type === 'lesson_skipped') && timing?.lesson === lesson) {
        advance(time)
        emit('lesson_timing', timing)
        timing = undefined
      }
    }
  }

  function close(time: number, menu: MenuName) {
    const index = menus.findIndex(entry => entry.menu === menu)
    if (index < 0) return
    advance(time)
    emit('menu_closed', menus.splice(index, 1)[0])
  }

  function flush(time: number) {
    advance(time)
    if (!focusedMs) return
    emit('session_activity', { focusedMs, interfaceMs, idleMs })
    focusedMs = interfaceMs = idleMs = 0
  }

  return { focus, input, observe, close, flush, screen }
}
