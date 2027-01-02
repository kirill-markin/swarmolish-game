import { track } from './analytics.ts'
import type { HandbookLink } from './bestiary.ts'
import type { WorldMap } from './campaign.ts'
import type { Race } from './content/races.ts'
import type { Army, KingdomCast } from './input/hotbar-layout.ts'
import type { JournalTarget, renderJournal } from './journal.ts'
import { upgradeLabel } from './locale/en/game.ts'
import { lazy } from './lazy.ts'
import { finalProgress, finalQuest, focusTarget, goalReady, progress, questDetails, trackedProgress, untrackQuest, viewGoal } from './locale/en/journal.ts'
import { journalResource, loadingJournal } from './locale/en/map-lessons.ts'
import type { KingdomStats } from './kingdom-stats.ts'
import type { KingdomState } from './kingdom.ts'
import type { Location } from './generation/campaign-base.ts'
import type { Lesson } from './onboarding.ts'
import { analyticsReward, rewardKey, type Reward, type Rewards } from './progression.ts'
import { subtaskLabel, type Quest, type TrackedQuest } from './quests.ts'

const screen = lazy(journalResource, () => import('./journal.ts'))
const goalDetails = lazy(journalResource, async () => {
  const [{ upgradePath }, { upgradeGoalLabel }] = await Promise.all([import('./upgrade-draft.ts'), import('./progression-labels.ts')])
  return { upgradePath, upgradeGoalLabel }
})

export type KingdomControls = {
  state: (id: number) => KingdomState & { conquestRace?: Race }
  rate: (site: Location) => Promise<number>
  aim: (spell: KingdomCast, id: number) => void
  confirm: (spell: KingdomCast, id?: number) => Promise<void>
  focus: (id: number) => void
}

export function bindJournal(dialog: HTMLDialogElement, map: WorldMap,
  worldMap: () => Promise<WorldMap>, stats: KingdomStats, owned: ReadonlyMap<number, Location>, available: boolean,
  quests: () => readonly Quest[], notice: (message: string) => void,
  army: () => Army, prepareTree: (focus?: Reward) => Promise<() => void>, pause: () => Promise<void>, resume: () => void,
  finish: (step: Lesson) => void, changeStar: (tracked: TrackedQuest) => void, report: (error: Error) => void,
  kingdom: KingdomControls) {
  document.querySelector('.game-actions')!.insertAdjacentHTML('beforebegin', `
    <div id="objectives">
      <div id="quest-tracker" hidden>
        <button id="tracked-quest"></button>
        <button id="untrack-quest">
          <svg viewBox="-2 -2 24 24" aria-hidden="true"><use href="#quest-star"/></svg>
        </button>
      </div>
      <button id="upgrade-goal" hidden aria-controls="journal" aria-haspopup="dialog">
        <span></span><b></b>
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
  const goal = document.querySelector<HTMLButtonElement>('#upgrade-goal')!
  const goalName = goal.querySelector('span')!
  const goalBalance = goal.querySelector('b')!
  const check = document.querySelector<SVGSVGElement>('#hint .objective-check')!
  const loading = dialog.querySelector<HTMLElement>('#journal-loading')!
  let lesson: Lesson | undefined
  let tracked: Quest | undefined
  let view: ReturnType<typeof renderJournal> | undefined
  let request = 0

  function open(initial: JournalTarget, town?: number, focus?: Reward) {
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
      view = renderJournal(dialog, initial, { available, quests: quests(), tracked: tracked?.id, town },
        { army, prepareTree: () => prepareTree(focus), stats, owned, kingdom, worldMap, strays, changeStar, fail })
      showStep(lesson)
    }).catch(fail)
  }

  button.onclick = () => {
    button.classList.remove('final-quest')
    open('quests')
  }
  shortcut.onclick = () => open('upgrades')
  dialog.addEventListener('bestiary-link', event => {
    const link = (event as CustomEvent<HandbookLink>).detail
    if (dialog.open && view) view.selectTab(link)
    else open(link)
  })
  dialog.onclose = () => {
    if (dialog.open) return
    view = undefined
    if (lesson === 'closeUpgrades' || lesson === 'closeJournal') finish(lesson)
    resume()
  }

  let pinned: Reward | undefined
  let goalRevision = 0
  goal.onclick = () => {
    if (!pinned) return
    track('upgrade_goal_focused', { reward: analyticsReward(pinned) })
    open('upgrades', undefined, pinned)
  }

  function showPoints(points: number, next: Reward | undefined, rewards: Rewards) {
    balance.textContent = demo.dataset.points = String(points)
    shortcut.hidden = points === 0
    shortcut.ariaLabel = shortcut.dataset.tooltip = upgradeLabel(points)
    showStep(lesson)
    const revision = ++goalRevision
    if (pinned !== next) goal.hidden = true
    pinned = next
    if (!next) return
    void goalDetails().then(({ upgradePath, upgradeGoalLabel }) => {
      if (revision !== goalRevision) return
      const path = upgradePath(rewardKey(next), new Set(rewards.map(rewardKey)))
      if (!path) throw new RangeError('Missing upgrade path for ' + rewardKey(next))
      const name = upgradeGoalLabel(next)
      const ready = points >= path.cost
      if (!goal.hidden && ready && !goal.classList.contains('ready')) notice(goalReady(name))
      goal.classList.toggle('ready', ready)
      goalName.textContent = name
      goalBalance.textContent = progress(points, path.cost)
      goal.dataset.tooltip = viewGoal(name, Math.max(0, path.cost - points))
      goal.hidden = false
    }).catch(report)
  }

  function showStep(step: Lesson | undefined) {
    lesson = step
    shortcut.toggleAttribute('data-guide', step === 'upgrade' && !shortcut.hidden)
    button.toggleAttribute('data-guide', step === 'openJournal' || step === 'starQuest' || step === 'closeJournal')
    view?.guideLesson(step === 'upgrade' && shortcut.hidden ? undefined : step)
  }

  target.onclick = () => {
    if (!tracked) return
    if (!tracked.target) return button.click()
    const quest = tracked.id
    void worldMap().then(() => {
      if (tracked?.id === quest && map.focusQuestTarget()) track('quest_target_focused', { quest })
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
    const quest = id && quests().find(q => q.id === id && q.status === 'open')
    tracked = quest
    hud.hidden = !quest
    map.setQuestTarget(quest?.target?.id)
    if (!quest) return
    const title = quest.id === 'domination' ? finalProgress(quest.goal - quest.progress)
      : quest.goal > 1 ? trackedProgress(quest.title, quest.progress, quest.goal) : quest.title
    target.dataset.tooltip = quest.target ? focusTarget : questDetails
    target.replaceChildren(objective(title, false),
      ...quest.subtasks.map(task => objective(subtaskLabel(task), task.completed)))
    star.ariaLabel = star.dataset.tooltip = untrackQuest(quest.title)
  }

  function refreshTargets() {
    showQuest(tracked?.id)
    view?.refreshTargets(quests(), tracked?.id)
  }

  function announceFinal() {
    notice(finalQuest)
    button.classList.add('final-quest')
  }

  return { showPoints, showStep, showQuest, refreshTargets, announceFinal, prepare: screen, open: () => button.click(), openTown: (id: number) => open('kingdom', id) }
}
