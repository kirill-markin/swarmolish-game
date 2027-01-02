import { track } from './analytics.ts'
import type { WorldMap } from './campaign.ts'
import type { Location } from './generation/campaign-base.ts'
import type { KingdomControls } from './journal-controls.ts'
import { journalTabs, type JournalTab } from './journal-tabs.ts'
import { renderKingdom } from './kingdom-dialog.ts'
import { renderTowns } from './town-dialog.ts'
import type { KingdomStats } from './kingdom-stats.ts'
import { kingdomTitle } from './locale/en/kingdom.ts'
import { title as upgradeTitle } from './locale/en/upgrades.ts'
import { renderBestiary, type HandbookLink } from './bestiary.ts'
import type { Army } from './input/hotbar-layout.ts'
import * as text from './locale/en/journal.ts'
import { closeJournal, journalResource, reopenJournal } from './locale/en/map-lessons.ts'
import type { Lesson } from './onboarding.ts'
import { subtaskLabel, type Quest, type TrackedQuest } from './quests.ts'
import { marker, settlementSheet } from './rendering/atlas-settlements.ts'
import './journal.css'

type JournalState = Readonly<{ available: boolean, quests: readonly Quest[], tracked: TrackedQuest, town?: number }>

function renderQuests(panel: HTMLElement, state: JournalState, onStar: (tracked: TrackedQuest) => void) {
  if (!state.available) {
    panel.textContent = text.noQuests
    return
  }
  const quests = state.quests.toSorted((a, b) => b.chapter - a.chapter)
  panel.innerHTML = `
    <div id="quest-list" role="group" aria-label="${text.quests}"></div>
    <article id="quest-details" aria-labelledby="quest-title" tabindex="0"></article>`
  const list = panel.querySelector('#quest-list')!
  const details = panel.querySelector('article')!
  details.style.setProperty('--settlement-sheet', settlementSheet)

  let starred = state.tracked
  let selected: Quest
  const rows = quests.map((quest, index) => {
    if (quests[index - 1]?.chapter !== quest.chapter) {
      const heading = document.createElement('h3')
      heading.textContent = text.chapter(quest.chapter, quest.chapterTitle)
      list.append(heading)
    }
    const row = document.createElement('div')
    row.className = 'quest-row'
    row.dataset.quest = quest.id
    const status = quest.status === 'completed' ? text.completed : quest.optional ? text.optionalQuest : text.mainQuest
    const count = quest.goal > 1 ? text.progress(quest.progress, quest.goal) : ''
    row.innerHTML = `
      <button class="panel" aria-controls="quest-details">
        <small data-status="${quest.status}">${status}</small>
        ${quest.title}${count ? ` <span class="quest-count">${count}</span>` : ''}
      </button>
      <button class="quest-star">
        <svg viewBox="0 0 20 20" aria-hidden="true"><use href="#quest-star"/></svg>
      </button>`
    const [show, star] = row.querySelectorAll('button')
    show.onclick = () => select(quest)
    star.hidden = quest.status === 'completed'
    star.onclick = () => {
      starred = starred === quest.id ? undefined : quest.id
      select(quest)
      onStar(starred)
    }
    list.append(row)
    return { quest, show, star }
  })

  function select(quest: Quest) {
    for (const row of rows) {
      row.show.ariaPressed = String(row.quest === quest)
      row.star.ariaPressed = String(row.quest.id === starred)
      row.star.ariaLabel = row.star.dataset.tooltip = (row.quest.id === starred ? text.untrackQuest : text.trackQuest)(row.quest.title)
    }
    if (selected === quest) return
    selected = quest
    const instructions = quest.instructions.map(step => `<li>${step}</li>`)
    const subtasks = quest.subtasks.map(task => `<li data-status="${task.completed ? 'completed' : 'open'}">${subtaskLabel(task)}</li>`)
    details.innerHTML = `
      <h3 id="quest-title">${quest.title}</h3>
      ${quest.goal > 1 ? `<div class="quest-progress" data-status="${quest.status}">${text.progress(quest.progress, quest.goal)}</div>` : ''}
      <p>${quest.description}</p>
      <ul>${instructions.join('')}${subtasks.join('')}</ul>`
    if (quest.target) details.prepend(marker(quest.target))
    details.scrollTop = 0
  }
  select(quests.find(quest => quest.id === starred) ?? quests[0])
  return rows.find(row => row.quest.status === 'open')?.star
}

const labels = { quests: text.quests, upgrades: upgradeTitle, kingdom: kingdomTitle, bestiary: text.bestiary }
const panels = { quests: 'journal-quests', upgrades: 'training', kingdom: 'kingdom', bestiary: 'journal-bestiary' }

type JournalActions = {
  army: () => Army
  prepareTree: () => Promise<() => void>
  stats: KingdomStats
  owned: ReadonlyMap<number, Location>
  kingdom: KingdomControls
  worldMap: () => Promise<WorldMap>
  strays: () => number
  changeStar: (tracked: TrackedQuest) => void
  fail: (error: Error) => void
}

export type JournalTarget = JournalTab | HandbookLink

export function renderJournal(dialog: HTMLDialogElement, initial: JournalTarget, state: JournalState, actions: JournalActions) {
  const body = dialog.querySelector<HTMLElement>('#journal-body')!
  body.hidden = false
  body.querySelector('#journal-title')!.textContent = journalResource
  const close = body.querySelector<HTMLButtonElement>('#close-journal')!
  close.ariaLabel = close.dataset.tooltip = closeJournal.action
  close.onclick = () => dialog.close()
  const guide = body.querySelector<HTMLElement>('#journal-guide')!
  const tabs = body.querySelector<HTMLElement>('.journal-tabs')!
  const items = journalTabs.map(tab => {
    const panel = body.querySelector<HTMLElement>('#' + panels[tab])!
    const button = document.createElement('button')
    button.id = tab + '-tab'
    button.role = 'tab'
    button.className = 'panel'
    button.textContent = labels[tab]
    button.setAttribute('aria-controls', panel.id)
    button.onclick = () => selectTab(tab)
    return { tab, button, panel }
  })
  tabs.replaceChildren(...items.map(item => item.button))
  const [quests, upgrades, kingdom, bestiary] = items
  let star = renderQuests(quests.panel, state, actions.changeStar)
  function refreshTargets(list: readonly Quest[], tracked: TrackedQuest) {
    star = renderQuests(quests.panel, { ...state, quests: list, tracked }, actions.changeStar)
  }
  let lesson: Lesson | undefined
  let selected: JournalTab | undefined
  let loading = false
  let ready = false
  let town = state.town

  function openKingdom() {
    const { panel } = kingdom
    const stats = document.createElement('div')
    renderKingdom(stats, actions.stats, actions.owned.size, actions.strays())
    panel.replaceChildren(stats)
    panel.scrollTop = 0
    if (!actions.owned.size) return
    const towns = document.createElement('article')
    towns.id = 'towns'
    towns.textContent = text.loadingSettlements
    panel.prepend(towns)
    void actions.worldMap().then(() => {
      if (!dialog.open || !towns.isConnected || panel.hidden) return
      renderTowns(towns, actions.owned, town, {
        state: actions.kingdom.state,
        rate: actions.kingdom.rate,
        fail: actions.fail,
        select(id) { town = id },
        focus(id) {
          dialog.close()
          actions.kingdom.focus(id)
        },
        aim(spell, id) {
          dialog.close()
          actions.kingdom.focus(id)
          actions.kingdom.aim(spell, id)
        },
      })
    }).catch(actions.fail)
  }

  function guideLesson(step: Lesson | undefined) {
    lesson = step
    const toStar = step === 'starQuest' && star?.hidden === false
    const toTree = step === 'upgrade' && selected !== 'upgrades'
    const closing = step === 'closeJournal' || step === 'closeUpgrades'
    quests.button.toggleAttribute('data-guide', toStar && !!quests.panel.hidden)
    upgrades.button.toggleAttribute('data-guide', toTree)
    star?.toggleAttribute('data-guide', toStar && !quests.panel.hidden)
    close.toggleAttribute('data-guide', closing)
    guide.textContent = closing && (step === 'closeJournal' || selected !== 'upgrades') ? closeJournal.action
      : toTree ? text.viewUpgrades : toStar ? quests.panel.hidden ? text.viewQuests : reopenJournal.detail : ''
  }

  function openTree() {
    if (ready || loading) return
    loading = true
    upgrades.panel.setAttribute('aria-busy', 'true')
    upgrades.panel.dataset.loading = text.loadingUpgrades
    void actions.prepareTree().then(show => {
      loading = false
      if (!dialog.open || !body.contains(upgrades.button)) return
      upgrades.panel.removeAttribute('aria-busy')
      if (upgrades.panel.hidden) return
      show()
      ready = true
    }).catch(actions.fail)
  }

  function selectTab(target: JournalTarget) {
    const previous = selected
    const tab = typeof target === 'string' ? target : 'bestiary'
    if (target === selected) return
    if (selected || tab !== 'quests') track('journal_tab_selected', { tab })
    selected = tab
    for (const item of items) {
      const active = item.tab === tab
      item.panel.hidden = !active
      item.button.ariaSelected = String(active)
      item.button.tabIndex = active ? 0 : -1
      if (active) item.button.focus({ preventScroll: true })
    }
    guideLesson(lesson)
    if (tab === 'quests') quests.panel.querySelector('.quest-row button:first-child[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
    if (tab === 'upgrades') openTree()
    if (tab === 'kingdom') openKingdom()
    if (typeof target !== 'string') {
      renderBestiary(bestiary.panel, actions.army(), {
        page: target.page,
        back() {
          if (previous) {
            bestiary.panel.replaceChildren()
            selectTab(previous)
          } else dialog.close()
          target.back()
        },
      })
    } else if (tab === 'bestiary' && !bestiary.panel.hasChildNodes()) renderBestiary(bestiary.panel, actions.army())
  }

  tabs.onkeydown = event => {
    const index = items.findIndex(item => item.button === event.target)
    if (event.key === 'Home') selectTab('quests')
    else if (event.key === 'End') selectTab('bestiary')
    else if (event.key === 'ArrowLeft') selectTab(items.at(index - 1)!.tab)
    else if (event.key === 'ArrowRight') selectTab(items[(index + 1) % items.length].tab)
    else return
    event.preventDefault()
  }
  dialog.addEventListener('close', () => {
    body.hidden = true
    tabs.onkeydown = null
    tabs.replaceChildren()
    close.removeAttribute('data-guide')
    for (const { panel } of items) {
      panel.hidden = true
      if (panel !== upgrades.panel) panel.replaceChildren()
    }
  }, { once: true })
  selectTab(initial)
  return { guideLesson, selectTab, refreshTargets }
}
