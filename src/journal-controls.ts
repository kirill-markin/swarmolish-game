import { track } from './analytics.ts'
import type { WorldMap } from './campaign.ts'
import type { Army } from './input/hotbar-layout.ts'
import type { TrackedQuest } from './journal.ts'
import { lazy } from './lazy.ts'
import { captureVillage, journalResource, loadingJournal } from './locale/en/map-lessons.ts'
import { westernVillageId, type Lesson } from './onboarding.ts'

const screen = lazy(journalResource, () => import('./journal.ts'))

export function bindJournal(dialog: HTMLDialogElement, map: WorldMap, available: boolean,
  army: () => Army, completed: () => boolean, pause: () => Promise<void>, resume: () => void,
  finish: (step: Lesson) => void, changeStar: (tracked: TrackedQuest) => void, report: (error: Error) => void) {
  document.querySelector('.game-actions')!.insertAdjacentHTML('beforebegin', '<div id="tracked-quest" hidden></div>')
  document.querySelector('#upgrades')!.insertAdjacentHTML('beforebegin', `
    <button id="open-journal" class="panel" aria-label="${journalResource}" aria-haspopup="dialog"
      aria-controls="journal" aria-keyshortcuts="J" data-tooltip="${journalResource}" disabled>
      <span>${journalResource}</span>
    </button>`)
  const button = document.querySelector<HTMLButtonElement>('#open-journal')!
  const hud = document.querySelector<HTMLElement>('#tracked-quest')!
  const body = dialog.querySelector<HTMLElement>('#journal-body')!
  hud.textContent = captureVillage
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

  function showQuest(quest: TrackedQuest) {
    tracked = quest
    hud.hidden = !tracked
    map.setQuestTarget(tracked ? westernVillageId : undefined)
  }

  return { showStep, showQuest, prepare: screen, open: () => button.click() }
}
