import { track } from './analytics.ts'
import type { CampaignProgress } from './campaign-codec.ts'
import { renderBestiary } from './bestiary.ts'
import type { Army } from './input/hotbar-layout.ts'
import * as text from './locale/en/journal.ts'
import { captureVillage, closeJournal, journalResource, reopenJournal } from './locale/en/map-lessons.ts'
import { westernVillageId, type Lesson } from './onboarding.ts'
import { marker, settlementSheet } from './rendering/atlas-settlements.ts'
import './journal.css'

export type TrackedQuest = CampaignProgress['trackedQuest']
type JournalState = Readonly<{ available: boolean, completed: boolean, tracked: TrackedQuest, lesson: Lesson | undefined }>
type Quest = Readonly<{
  id: NonNullable<TrackedQuest>
  title: string
  description: string
  status: 'open' | 'completed'
  icon: HTMLElement
  subtasks: readonly { label: string, optional?: boolean }[]
}>

function renderQuests(panel: HTMLElement, state: JournalState, onStar: (tracked: TrackedQuest) => void) {
  if (!state.available) {
    panel.textContent = text.noQuests
    return
  }
  const quests: readonly Quest[] = [{
    id: 'village',
    title: captureVillage,
    description: text.villageRoute,
    status: state.completed ? 'completed' : 'open',
    icon: marker({ id: westernVillageId, kind: 'Village', race: 'humans' }),
    subtasks: [{ label: text.buildings }, { label: text.guards }],
  }]
  panel.innerHTML = `
    <div id="quest-list" role="group" aria-label="${text.quests}"></div>
    <article id="quest-details" aria-labelledby="quest-title" tabindex="0"></article>`
  const list = panel.querySelector('#quest-list')!
  const details = panel.querySelector('article')!
  details.style.setProperty('--settlement-sheet', settlementSheet)

  let starred = state.tracked
  let selected: Quest
  const rows = quests.map(quest => {
    const row = document.createElement('div')
    row.className = 'quest-row'
    row.innerHTML = `
      <button class="panel" aria-controls="quest-details">
        <small data-status="${quest.status}">${text[quest.status]}</small>${quest.title}
      </button>
      <button class="panel quest-star" aria-label="${text.trackQuest(quest.title)}">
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
      row.star.dataset.tooltip = (row.quest.id === starred ? text.untrackQuest : text.trackQuest)(row.quest.title)
    }
    if (selected === quest) return
    selected = quest
    details.innerHTML = `
      <h3 id="quest-title">${quest.title}</h3>
      <p>${quest.description}</p>
      <ul>${quest.subtasks.map(task => `<li>${task.optional ? text.optional(task.label) : task.label}</li>`).join('')}</ul>`
    details.prepend(quest.icon)
    details.scrollTop = 0
  }
  select(quests.find(quest => quest.id === starred) ?? quests[0])
  return rows.find(row => row.quest.status === 'open')?.star
}

export function renderJournal(dialog: HTMLDialogElement, army: Army, state: JournalState, onStar: (tracked: TrackedQuest) => void) {
  const body = dialog.querySelector<HTMLElement>('#journal-body')!
  body.innerHTML = `
    <div class="journal-heading">
      <h2 id="journal-title" tabindex="-1" autofocus>${journalResource}</h2>
      <div class="journal-tabs" role="tablist" aria-labelledby="journal-title">
        <button id="quests-tab" role="tab" class="panel" aria-selected="true" aria-controls="journal-quests">${text.quests}</button>
        <button id="bestiary-tab" role="tab" class="panel" aria-selected="false" tabindex="-1" aria-controls="journal-bestiary">${text.bestiary}</button>
      </div>
      <button id="close-journal" class="panel dialog-close" aria-label="${closeJournal.action}" data-tooltip="${closeJournal.action}" aria-keyshortcuts="Escape">×</button>
    </div>
    <section id="journal-quests" role="tabpanel" aria-labelledby="quests-tab"></section>
    <section id="journal-bestiary" role="tabpanel" aria-labelledby="bestiary-tab" hidden></section>
    <p id="journal-guide" role="status"></p>
    <p class="save-status" data-save-status role="status"></p>`
  const close = body.querySelector<HTMLButtonElement>('#close-journal')!
  close.onclick = () => dialog.close()
  const guide = body.querySelector<HTMLElement>('#journal-guide')!
  const tabs = body.querySelector<HTMLElement>('.journal-tabs')!
  const [questsTab, bestiaryTab] = tabs.querySelectorAll('button')
  const [quests, bestiary] = body.querySelectorAll('section')
  const star = renderQuests(quests, state, onStar)
  let lesson = state.lesson
  function guideLesson(step: Lesson | undefined) {
    lesson = step
    const toStar = step === 'starQuest' && star?.hidden === false
    questsTab.toggleAttribute('data-guide', toStar && !!quests.hidden)
    star?.toggleAttribute('data-guide', toStar && !quests.hidden)
    close.toggleAttribute('data-guide', step === 'closeJournal')
    guide.textContent = step === 'closeJournal' ? closeJournal.action : toStar ? quests.hidden ? text.viewQuests : reopenJournal.detail : ''
  }

  function selectTab(tab: 'quests' | 'bestiary') {
    const showQuests = tab === 'quests'
    if (showQuests === !quests.hidden) return
    quests.hidden = !showQuests
    bestiary.hidden = showQuests
    questsTab.ariaSelected = String(showQuests)
    bestiaryTab.ariaSelected = String(!showQuests)
    questsTab.tabIndex = showQuests ? 0 : -1
    bestiaryTab.tabIndex = showQuests ? -1 : 0
    if (!showQuests && !bestiary.hasChildNodes()) renderBestiary(bestiary, army)
    track('journal_tab_selected', { tab })
    guideLesson(lesson)
  }
  questsTab.onclick = () => selectTab('quests')
  bestiaryTab.onclick = () => selectTab('bestiary')
  tabs.onkeydown = event => {
    let target: HTMLButtonElement
    if (event.key === 'Home') target = questsTab
    else if (event.key === 'End') target = bestiaryTab
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') target = quests.hidden ? questsTab : bestiaryTab
    else return
    event.preventDefault()
    target.focus()
    target.click()
  }
  guideLesson(lesson)
  questsTab.focus({ preventScroll: true })
  return guideLesson
}
