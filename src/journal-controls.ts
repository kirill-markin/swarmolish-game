import { track } from './analytics.ts'
import type { WorldMap } from './campaign.ts'
import type { Army } from './input/hotbar-layout.ts'
import { lazy } from './lazy.ts'
import { focusTarget, untrackQuest } from './locale/en/journal.ts'
import { journalResource, loadingJournal } from './locale/en/map-lessons.ts'
import type { Lesson } from './onboarding.ts'
import { campaignQuests, subtaskLabel, type TrackedQuest } from './quests.ts'

const screen = lazy(journalResource, () => import('./journal.ts'))

export function bindJournal(dialog: HTMLDialogElement, setTarget: WorldMap['setQuestTarget'],
  worldMap: () => Promise<WorldMap>, available: boolean,
  army: () => Army, completed: () => boolean, pause: () => Promise<void>, resume: () => void,
  finish: (step: Lesson) => void, changeStar: (tracked: TrackedQuest) => void, report: (error: Error) => void) {
  document.querySelector('.game-actions')!.insertAdjacentHTML('beforebegin', `
    <div id="quest-tracker" hidden>
      <button id="tracked-quest" data-tooltip="${focusTarget}"></button>
      <button id="untrack-quest">
        <svg viewBox="-2 -2 24 24" aria-hidden="true"><use href="#quest-star"/></svg>
      </button>
    </div>`)
  document.querySelector('#upgrades')!.insertAdjacentHTML('beforebegin', `
    <button id="open-journal" class="panel" aria-label="${journalResource}" aria-haspopup="dialog"
      aria-controls="journal" aria-keyshortcuts="J" data-tooltip="${journalResource}" disabled>
      <span>${journalResource}</span>
    </button>`)
  const button = document.querySelector<HTMLButtonElement>('#open-journal')!
  const hud = document.querySelector<HTMLElement>('#quest-tracker')!
  const [target, star] = hud.querySelectorAll('button')
  const check = document.querySelector<SVGSVGElement>('#hint .objective-check')!
  const body = dialog.querySelector<HTMLElement>('#journal-body')!
  let lesson: Lesson | undefined
  let tracked: TrackedQuest
  let guide: ((step: Lesson | undefined) => void) | undefined
  let request = 0

  async function open() {
    const current = ++request
    body.textContent = loadingJournal
    dialog.showModal()
    const [{ renderJournal }] = await Promise.all([screen(), pause()])
    if (!dialog.open || request !== current) return
    track('menu_opened', { menu: 'journal' })
    finish('openJournal')
    guide = renderJournal(dialog, army(), { available, completed: completed(), tracked, lesson }, changeStar)
  }

  button.onclick = () => void open().catch(error => {
    dialog.close()
    report(error)
  })
  dialog.onclose = () => {
    if (dialog.open) return
    guide = undefined
    body.replaceChildren()
    finish('closeJournal')
    resume()
  }

  function showStep(step: Lesson | undefined, locked: boolean) {
    lesson = step
    button.disabled = locked
    button.toggleAttribute('data-guide', step === 'openJournal' || step === 'starQuest' || step === 'closeJournal')
    guide?.(step)
  }

  target.onclick = () => {
    const quest = tracked
    if (!quest) return
    void worldMap().then(map => {
      if (tracked === quest && map.focusQuestTarget()) track('quest_target_focused', { quest })
    }).catch(report)
  }
  star.onclick = () => changeStar(undefined)

  function objective(label: string, done: boolean) {
    const row = document.createElement('span')
    row.classList.toggle('checked', done)
    row.append(check.cloneNode(true), label)
    return row
  }

  function showQuest(id: TrackedQuest) {
    tracked = id
    hud.hidden = !id
    if (!id) return setTarget(undefined)
    const quest = campaignQuests(completed()).find(quest => quest.id === id)!
    target.replaceChildren(objective(quest.title, false),
      ...quest.subtasks.map(task => objective(subtaskLabel(task), task.completed)))
    star.ariaLabel = star.dataset.tooltip = untrackQuest(quest.title)
    setTarget(quest.target.id)
  }

  return { showStep, showQuest, prepare: screen, open: () => button.click() }
}
