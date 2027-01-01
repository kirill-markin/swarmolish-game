import { track } from './analytics.ts'
import type { WorldMap } from './campaign.ts'
import type { Race } from './content/races.ts'
import type { Army } from './input/hotbar-layout.ts'
import { upgradeLabel } from './locale/en/game.ts'
import { lazy } from './lazy.ts'
import { focusTarget, untrackQuest } from './locale/en/journal.ts'
import { journalResource, loadingJournal } from './locale/en/map-lessons.ts'
import type { KingdomStats } from './kingdom-stats.ts'
import type { KingdomAction, KingdomState } from './kingdom.ts'
import type { Location } from './generation/campaign-base.ts'
import { westernVillageId, type Lesson } from './onboarding.ts'
import { campaignQuests, subtaskLabel, type TrackedQuest } from './quests.ts'

const screen = lazy(journalResource, () => import('./journal.ts'))

export type KingdomControls = {
  state: (id: number) => KingdomState & { conquestRace?: Race }
  rate: (site: Location) => Promise<number>
  setConquestRace: (race: Race | undefined) => void
  cast: (action: KingdomAction) => Promise<void>
  focus: (id: number) => void
}

export function bindJournal(dialog: HTMLDialogElement, map: WorldMap,
  worldMap: () => Promise<WorldMap>, stats: KingdomStats, owned: ReadonlyMap<number, Location>, available: boolean,
  army: () => Army, prepareTree: () => Promise<() => void>, pause: () => Promise<void>, resume: () => void,
  finish: (step: Lesson) => void, changeStar: (tracked: TrackedQuest) => void, report: (error: Error) => void,
  kingdom: KingdomControls) {
  document.querySelector('.game-actions')!.insertAdjacentHTML('beforebegin', `
    <div id="quest-tracker" hidden>
      <button id="tracked-quest" data-tooltip="${focusTarget}"></button>
      <button id="untrack-quest">
        <svg viewBox="-2 -2 24 24" aria-hidden="true"><use href="#quest-star"/></svg>
      </button>
    </div>`)
  const shortcut = document.querySelector<HTMLButtonElement>('#upgrades')!
  shortcut.insertAdjacentHTML('afterend', `
    <button id="open-journal" class="panel" aria-label="${journalResource}" aria-haspopup="dialog"
      aria-controls="journal" aria-keyshortcuts="J" data-tooltip="${journalResource}">
      <span>${journalResource}</span>
    </button>`)
  const button = document.querySelector<HTMLButtonElement>('#open-journal')!
  const balance = shortcut.querySelector('#points')!
  const demo = document.querySelector<HTMLElement>('#button-demo')!
  const hud = document.querySelector<HTMLElement>('#quest-tracker')!
  const [target, star] = hud.querySelectorAll('button')
  const check = document.querySelector<SVGSVGElement>('#hint .objective-check')!
  const loading = dialog.querySelector<HTMLElement>('#journal-loading')!
  const completed = () => owned.has(westernVillageId)
  let lesson: Lesson | undefined
  let tracked: TrackedQuest
  let guide: ((step: Lesson | undefined) => void) | undefined
  let request = 0

  function open(initial: 'quests' | 'upgrades' | 'kingdom', town?: number) {
    const current = ++request
    loading.textContent = loadingJournal
    dialog.showModal()
    function fail(error: Error) {
      if (current === request) dialog.close()
      report(error)
    }
    void Promise.all([screen(), pause()]).then(([{ renderJournal }]) => {
      if (!dialog.open || request !== current) return
      loading.textContent = ''
      track('menu_opened', { menu: 'journal' })
      finish('openJournal')
      const strays = () => map.strays.troops.reduce((n, troop) => n + Number(troop.erased === undefined), 0)
      guide = renderJournal(dialog, initial, { available, completed: completed(), tracked, town },
        { army, prepareTree, stats, owned, kingdom, worldMap, strays, changeStar, fail })
      showStep(lesson)
    }).catch(fail)
  }

  button.onclick = () => open('quests')
  shortcut.onclick = () => open('upgrades')
  dialog.onclose = () => {
    if (dialog.open) return
    guide = undefined
    if (lesson === 'closeUpgrades' || lesson === 'closeJournal') finish(lesson)
    resume()
  }

  function showPoints(points: number) {
    balance.textContent = demo.dataset.points = String(points)
    shortcut.hidden = points === 0
    shortcut.ariaLabel = shortcut.dataset.tooltip = upgradeLabel(points)
    showStep(lesson)
  }

  function showStep(step: Lesson | undefined) {
    lesson = step
    shortcut.toggleAttribute('data-guide', step === 'upgrade' && !shortcut.hidden)
    button.toggleAttribute('data-guide', step === 'openJournal' || step === 'starQuest' || step === 'closeJournal')
    guide?.(step === 'upgrade' && shortcut.hidden ? undefined : step)
  }

  target.onclick = () => {
    const quest = tracked
    if (!quest) return
    void worldMap().then(() => {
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
    if (!id) return map.setQuestTarget(undefined)
    const quest = campaignQuests(completed()).find(quest => quest.id === id)!
    target.replaceChildren(objective(quest.title, false),
      ...quest.subtasks.map(task => objective(subtaskLabel(task), task.completed)))
    star.ariaLabel = star.dataset.tooltip = untrackQuest(quest.title)
    map.setQuestTarget(quest.target.id)
  }

  return { showPoints, showStep, showQuest, prepare: screen, open: () => button.click(), openTown: (id: number) => open('kingdom', id) }
}
