import * as text from './locale/en/upgrades.ts'
import { closeJournal } from './locale/en/map-lessons.ts'
import { spellText } from './locale/en/content.ts'
import type { Race } from './content/races.ts'
import { track } from './analytics.ts'
import { countAction } from './play-metrics.ts'
import { armyUnit, unitCatalogs, unitFor } from './content/units.ts'
import humans from './generated/humans-portraits-detail.webp.ts'
import demons from './generated/demons-portraits-detail.webp.ts'
import { unitJob } from './content/unit-jobs.ts'
import { emblem } from './emblems.ts'
import { openPreview, openUpgrade, openWizardAction } from './upgrade-handbook.ts'
import { analyticsReward, armyFor, rewardKey, starterSlot, summonLimit, type Bonuses, type OpeningMilestone, type Reward, type Rewards } from './progression.ts'
import { abilityLabels, trainingLabel } from './progression-labels.ts'
import type { Town } from './kingdom.ts'
import { wizardActions } from './wizard-actions.ts'
import { portrait, recruitDescription, type Portraits } from './roster.ts'
import { prepareUpgrades, routes, upgradePath } from './upgrade-draft.ts'
import { arrangeCaptions } from './input/upgrade-captions.ts'
import { bindUpgradeCamera } from './input/upgrade-camera.ts'
import { bindUpgradeCallout, type Entry } from './input/upgrade-callout.ts'
import { center, height, sectorLabel, sectors, upgradeMap, width, wizardSkills, type Marker } from './upgrade-layout.ts'
import { branches, trees } from './upgrade-trees/index.ts'
import type { Point } from './upgrade-trees/definition.ts'
import { seal } from './upgrade-seal.ts'
import './victory.css'

const dialog = document.querySelector<HTMLDialogElement>('#journal')!
const training = dialog.querySelector<HTMLElement>('#training')!
training.insertAdjacentHTML('afterbegin', `
  <section id="preparation">
    <div class="tree-heading">
      <div class="tree-key">
        <span>${text.learned}</span><span>${text.available}</span><span class="selection-key">${emblem('owned')}${text.selected}</span>
        <span>${text.locked}</span><span>${text.comingSoon}</span>
      </div>
      <div class="upgrade-balance" role="status"><strong id="upgrade-points"></strong> <span id="point-label"></span></div>
    </div>
    <div class="tree-view">
      <div id="tree-scroll">
        <div id="rewards" role="group" aria-label="${text.tree}"></div>
      </div>
    </div>
    <div class="training-footer">
      <div id="reward-prompt" aria-live="polite"></div>
      <div id="upgrade-selection" role="group" aria-label="${text.selection}"></div>
      <button id="buy-upgrades" class="panel" aria-describedby="reward-prompt" disabled>${text.buy}</button>
    </div>
  </section>`)
const close = dialog.querySelector<HTMLButtonElement>('#close-journal')!
const buy = training.querySelector<HTMLButtonElement>('#buy-upgrades')!
const selection = training.querySelector<HTMLElement>('#upgrade-selection')!
const counter = training.querySelector('.upgrade-balance')!
const balance = training.querySelector('#upgrade-points')!
const prompt = training.querySelector('#reward-prompt')!
const tree = training.querySelector<HTMLElement>('#rewards')!
const viewport = training.querySelector<HTMLElement>('#tree-scroll')!
const callout = bindUpgradeCallout(viewport, tree)
const camera = bindUpgradeCamera(viewport, tree, callout)
const detailedPortraits = { humans, demons }
dialog.addEventListener('close', () => {
  if (dialog.open) return
  tree.replaceChildren()
  selection.replaceChildren()
  buy.removeAttribute('data-guide')
  buy.onclick = null
})

type Description = { name: string, effect: string, trait?: boolean, label?: string }
function describe(reward: Reward, bonuses: Bonuses | undefined): Description {
  if (reward.kind === 'unit') {
    const unit = armyUnit(reward.troop)
    const details = recruitDescription(unit.race, unit.slot, unitJob(unit.race, unit.slot))
    const limit = summonLimit(unitFor(unit.race, unit.slot), 1, bonuses)
    return { ...details, effect: text.recruit(limit, details.effect) }
  }
  if (reward.kind === 'ability') return abilityLabels[reward.id]
  if (reward.kind === 'spell') return spellText(reward.id)
  const { name, effect, owner, step, ranked, trait, value } = trainingLabel(reward.id, bonuses)
  return trait ? { name, effect: text.withDetail(owner, effect), trait }
    : { name: ranked ? text.rank(name, step) : name, effect, label: value(step) }
}

function position(element: HTMLElement, [x, y]: Point) {
  element.dataset.x = String(x)
  element.dataset.y = String(y)
}

function rimLabels() {
  for (const [index, [id, label]] of sectors.entries()) {
    const [x, y] = sectorLabel(index)
    const button = document.createElement('button')
    button.className = 'rim-label'
    button.dataset.sector = id
    button.textContent = label
    position(button, [x, y])
    if (!Object.hasOwn(trees, id)) {
      button.classList.add('future')
      button.ariaLabel = text.withDetail(label, text.futureFaction)
    }
    button.onclick = () => {
      callout.dismiss()
      camera.branch({ x: width / 2 + (x - width / 2) * .58, y: height / 2 + (y - height / 2) * .58 })
    }
    tree.append(button)
  }
}

function branchLayer(lines: string[]) {
  return `<svg class="branches" viewBox="0 0 ${width} ${height}" aria-hidden="true">${lines.join('')}</svg>`
}

function tile(sector: HTMLElement, marker: Pick<Marker, 'at' | 'radius' | 'key'>, kind: string, label: string) {
  const group = document.createElement('div')
  group.className = 'upgrade-tile ' + kind
  position(group, marker.at)
  group.style.setProperty('--diameter', 2 * marker.radius + 'px')
  const button = document.createElement('button')
  button.className = 'node'
  button.dataset.node = marker.key
  group.append(button)
  if (label) {
    const caption = document.createElement('span')
    caption.textContent = label
    group.append(caption)
  }
  sector.append(group)
  return button
}

export function showTree(
  rewards: Rewards, points: number, milestone: OpeningMilestone,
  portraits: Record<Race, Portraits>, starter: ImageBitmap,
  notify: (message: string, dialog: HTMLDialogElement) => void,
  savePurchase: (purchased: Rewards, balance: number, milestone: OpeningMilestone) => void,
  guideClose: () => boolean,
  goal: { current?: Reward, pin: (reward: Reward | undefined) => void, focus?: Reward },
  towns?: readonly Town[],
) {
  const freeUnit = starterSlot(rewards)
  tree.replaceChildren(seal(armyUnit(freeUnit).race, starter))
  rimLabels()
  let purchased = rewards
  let unspent = points
  let openingMilestone = milestone
  let choices: Reward[] = []
  let pinned = goal.current && rewardKey(goal.current)
  const bonuses = armyFor(rewards, towns).bonuses
  const entries = new Map<string, Entry>()
  const paths = new Map<string, SVGPathElement>()
  const initial = routes(prepareUpgrades(rewards, points, [], milestone).trees)

  function addIcon(button: HTMLButtonElement, reward: Reward) {
    if (reward.kind === 'unit') {
      const { race, slot } = armyUnit(reward.troop)
      button.prepend(portrait(portraits[race], slot))
      if (!button.dataset.node) return
      const { order } = unitCatalogs[race]
      const index = order.indexOf(unitFor(race, slot))
      const face = new Image()
      face.alt = ''
      face.draggable = false
      face.decoding = 'async'
      // object-fit crops a square from the strip. Keep the small face until it loads.
      face.style.objectPosition = `${100 * index / (order.length - 1)}% 0`
      face.onload = () => button.prepend(face)
      face.src = detailedPortraits[race]
    } else button.insertAdjacentHTML('afterbegin', emblem(reward.id))
  }

  function jump(entry: Entry) {
    camera.inspect(entry.button)
    entry.button.focus({ preventScroll: true })
    callout.show(entry, entries, jump)
  }

  function register(entry: Entry) {
    const { button } = entry
    entries.set(button.dataset.node!, entry)
    button.ariaKeyShortcuts = 'I'
    button.onfocus = () => {
      if (button.matches(':focus-visible')) callout.show(entry, entries, jump)
    }
    button.onkeydown = event => {
      if (event.code === 'KeyI') entry.details()
      if (event.code === 'KeyP' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey
        && entry.togglePin && entry.state !== 'learned') {
        entry.togglePin()
        callout.show(entry, entries, jump)
      }
    }
    button.oncontextmenu = event => {
      event.preventDefault()
      entry.details()
    }
    button.onclick = () => {
      if (button.getBoundingClientRect().width < 24) camera.inspect(button)
      callout.show(entry, entries, jump)
    }
  }

  tree.insertAdjacentHTML('beforeend', branchLayer(wizardSkills.map(({ key, at }) =>
    `<path class="learned" data-to="${key}" d="M${center}L${at}"/>`)))
  for (const marker of wizardSkills) {
    const { name, effect } = wizardActions[marker.key]
    const button = tile(tree, marker, 'spell', name)
    button.classList.add('learned')
    button.ariaLabel = button.dataset.tooltip = name
    button.ariaDescription = effect
    button.innerHTML = emblem(marker.key)
    register({ button, name, effect, status: text.learned, state: 'learned', learned: true, details: () => openWizardAction(marker.key, armyFor(purchased, towns)) })
  }
  for (const branch of branches()) {
    const sector = document.createElement('div')
    sector.dataset.sector = branch
    sector.setAttribute('role', 'group')
    sector.ariaLabel = sectors.find(([id]) => id === branch)?.[1] ?? text.passives
    tree.append(sector)
    const { nodes, edges } = upgradeMap(branch)
    const markers = new Map(nodes.map(node => [node.key, node]))
    const lines = edges.map(({ from, to, via }) => {
      const start = markers.get(from)!.at
      const end = markers.get(to)!.at
      const path = via.length === 1 ? 'Q' + via[0] : 'L' + via.join(' ')
      return `<path data-to="${to}" d="M${start}${path} ${end}"/>`
    })
    sector.innerHTML = branchLayer(lines)
    for (const path of sector.querySelectorAll<SVGPathElement>('[data-to]')) paths.set(path.dataset.to!, path)
    for (const marker of nodes) {
      if (marker.key === 'player') continue
      if (marker.preview) {
        const { id, parent } = marker.preview
        const { name, effect } = text.futureSkills[id]
        const button = tile(sector, marker, 'spell', name)
        button.classList.add('future')
        button.innerHTML = emblem('future')
        button.ariaLabel = button.dataset.tooltip = text.withDetail(name, text.comingSoon)
        button.ariaDescription = effect
        paths.get(marker.key)!.classList.add('future')
        register({ button, name, effect, parent, status: text.comingSoon, learned: false, details: () => openPreview(id) })
        continue
      }
      const { node, parents } = initial.get(marker.key)!
      const { reward } = node
      const { name, effect, label, trait } = describe(reward, bonuses)
      const kind = (branch === 'kingdom' ? 'spell' : reward.kind) + (marker.ultimate ? ' ultimate' : trait ? ' trait' : '')
      const button = tile(sector, marker, kind, label ?? name)
      addIcon(button, reward)
      button.toggleAttribute('data-pinned', marker.key === pinned)
      const entry: Entry = {
        button, name, effect, status: '', learned: false,
        parent: parents.length ? rewardKey(parents[0].reward) : undefined,
        details: () => openUpgrade(purchased, node, entry.status, towns),
        togglePin() {
          if (pinned) entries.get(pinned)!.button.removeAttribute('data-pinned')
          pinned = pinned === marker.key ? undefined : marker.key
          button.toggleAttribute('data-pinned', !!pinned)
          goal.pin(pinned ? reward : undefined)
          track('upgrade_goal_changed', { reward: analyticsReward(reward), starred: !!pinned })
        },
      }
      register(entry)
    }
  }

  function deselect(key: string) {
    choices = choices.filter(choice => rewardKey(choice) !== key)
  }

  function drawSelection() {
    selection.replaceChildren(...choices.map((reward, index) => {
      const key = rewardKey(reward)
      const remove = document.createElement('button')
      remove.dataset.remove = key
      remove.dataset.tooltip = remove.ariaLabel = text.remove(entries.get(key)!.name)
      addIcon(remove, reward)
      remove.onclick = () => {
        callout.dismiss()
        deselect(key)
        render()
        const next = selection.querySelectorAll('button')[Math.min(index, choices.length - 1)]
        if (next) next.focus()
        else close.focus({ preventScroll: true })
      }
      return remove
    }))
  }

  function render() {
    const army = prepareUpgrades(purchased, unspent, choices, openingMilestone)
    choices = army.selected
    const cost = unspent - army.remaining
    counter.classList.toggle('has-points', army.remaining > 0)
    balance.textContent = String(army.remaining)
    training.querySelector('#point-label')!.textContent = text.pointsLabel(army.remaining)
    const byKey = routes(army.trees)
    const selected = new Set(choices.map(rewardKey))
    for (const [key, { node, parents }] of byKey) {
      const entry = entries.get(key)!
      const { button, name, effect } = entry
      const { reward, available, rank } = node
      const pending = selected.has(key)
      const starter = reward.kind === 'unit' && reward.troop === freeUnit
      const locked = !rank && parents.some(parent => !parent.rank)
      const price = text.price(node.cost)
      const state = pending ? 'selected' : rank ? 'learned' : available ? 'available' : 'locked'
      const status = starter ? text.starter : pending ? text.withDetail(text.selected, price) : rank ? text.learned
        : locked ? text.lockedPrice(node.cost, upgradePath(key, army.owned)!.cost) : available ? price : text.needs(node.cost)
      if (entry.state === state && entry.status === status) continue
      entry.state = state
      entry.learned = !!rank
      entry.status = status
      button.ariaLabel = button.dataset.tooltip = text.withDetail(name, status)
      button.ariaDescription = effect
      button.ariaKeyShortcuts = state === 'learned' ? 'I' : 'I P'
      button.className = 'node ' + state
      button.ariaPressed = pending || available ? String(pending) : null
      paths.get(key)!.setAttribute('class', state)
      button.onclick = () => {
        if (pending || available) {
          if (pending) deselect(key)
          else choices.push(reward)
          render()
          if (!pending) selection.scrollLeft = selection.scrollWidth
        } else if (!rank && !locked) countAction('upgrade:funds', 1)
        if (button.getBoundingClientRect().width < 24) camera.inspect(button)
        callout.show(entry, entries, jump)
      }
    }
    drawSelection()
    const teaching = training.classList.contains('teaching')
    const fireball = entries.get('fireball')!.button
    const needsFireball = teaching && !selected.has('fireball')
    fireball.toggleAttribute('data-guide', needsFireball)
    buy.toggleAttribute('data-guide', teaching && !needsFireball)
    buy.disabled = !teaching && cost === 0
    buy.textContent = cost ? text.buyFor(cost) : text.buy
    buy.onclick = () => {
      if (!dialog.open || training.hidden || buy.disabled) return
      callout.dismiss()
      if (needsFireball) {
        camera.inspect(fireball)
        notify(army.remaining ? text.needFireball
          : text.needPoint, dialog)
        return
      }
      savePurchase(army.draft, army.remaining, army.openingMilestone)
      if (pinned && selected.has(pinned)) {
        entries.get(pinned)!.button.removeAttribute('data-pinned')
        pinned = undefined
      }
      dialog.querySelector('#journal-bestiary')!.replaceChildren()
      let remaining = unspent
      for (const reward of army.selected) {
        const { cost } = byKey.get(rewardKey(reward))!.node
        remaining -= cost
        track('upgrade_purchased', { kind: reward.kind, reward: analyticsReward(reward), cost, balance: remaining })
      }
      if (teaching && !guideClose()) return dialog.close()
      openingMilestone = army.openingMilestone
      purchased = army.draft
      if (towns?.length && army.selected.some(r => r.kind === 'ability' && (r.id === 'militaryEmpire' || r.id === 'blessedLands'))) {
        const updated = armyFor(purchased, towns).bonuses
        for (const [key, { node }] of byKey) {
          if (node.reward.kind !== 'unit' && node.reward.kind !== 'training') continue
          const entry = entries.get(key)!
          const { effect, label } = describe(node.reward, updated)
          entry.button.ariaDescription = entry.effect = effect
          const caption = entry.button.nextElementSibling
          if (caption && label) caption.textContent = label
        }
      }
      unspent = army.remaining
      choices = []
      render()
      close.focus({ preventScroll: true })
    }
    prompt.textContent = guideClose() ? closeJournal.action : teaching ? text.buyFireball : army.complete ? text.mastered
      : cost ? text.confirm : text.selectUpgrade
  }
  render()
  arrangeCaptions(tree)
  camera.open()
  if (pinned && goal.focus === goal.current) jump(entries.get(pinned)!)
}
