import { races, type Race } from './content/races.ts'
import { unitJob } from './content/unit-jobs.ts'
import { emblem, handbookEmblem } from './emblems.ts'
import { infoButton } from './input/info-button.ts'
import { openUpgrade } from './upgrade-handbook.ts'
import {
  cooldown, duration, rewardKey, upgradeCost,
  type OpeningMilestone, type Reward, type Rewards, type TreeNode,
} from './progression.ts'
import { abilityLabels, spells, upgrades } from './progression-labels.ts'
import { portrait, recruitDescription, type Portraits } from './roster.ts'
import { campaignPlans, prepareUpgrades, routes } from './upgrade-draft.ts'
import { bindUpgradeCamera } from './input/upgrade-camera.ts'
import { upgradeMap } from './upgrade-layout.ts'
import type { Point } from './upgrade-trees/definition.ts'
import { seal } from './upgrade-seal.ts'
import './victory.css'

const training = document.querySelector<HTMLDialogElement>('#training')!
training.insertAdjacentHTML('afterbegin', `
  <section id="preparation">
    <div class="tree-heading">
      <h2 id="upgrade-title" tabindex="-1" autofocus>Upgrades</h2>
      <span id="army-name"></span>
      <div class="tree-key">
        <span>Learned</span><span>Available</span><span class="selection-key">${emblem('owned')}Selected</span>
        <span>Locked</span><span>Preview</span>
      </div>
      <div class="upgrade-balance" role="status"><strong id="upgrade-points"></strong> <span id="point-label"></span></div>
      <button id="close-training" class="panel dialog-close" aria-label="Close upgrades">×</button>
    </div>
    <div class="tree-view">
      <div id="tree-scroll">
        <div id="rewards" role="group" aria-label="Upgrade tree"></div>
      </div>
    </div>
    <div class="training-footer">
      <div id="details" aria-live="polite"></div>
      <div id="reward-prompt" aria-live="polite"></div>
      <div id="upgrade-selection" role="group" aria-label="Selected upgrades"></div>
      <button id="buy-upgrades" class="panel" disabled>Buy</button>
    </div>
  </section>`)
const close = training.querySelector<HTMLButtonElement>('#close-training')!
const buy = training.querySelector<HTMLButtonElement>('#buy-upgrades')!
const selection = training.querySelector<HTMLElement>('#upgrade-selection')!
const counter = training.querySelector('.upgrade-balance')!
const balance = training.querySelector('#upgrade-points')!
const prompt = training.querySelector('#reward-prompt')!
const tree = training.querySelector<HTMLElement>('#rewards')!
const camera = bindUpgradeCamera(training.querySelector('#tree-scroll')!, tree)
const details = training.querySelector('#details')!
close.onclick = () => training.close()

function describe(race: Race, { reward, rank, limit }: TreeNode) {
  if (reward.kind === 'unit') return recruitDescription(race, reward.troop, unitJob(race, reward.troop))
  if (reward.kind === 'ability') return abilityLabels[reward.id]
  if (reward.kind === 'spell') {
    const { name, effect } = spells[reward.id]
    return { name, effect: `Cast for ${duration}s · ${effect} ${cooldown}s cooldown.` }
  }
  const { name, effect, value } = upgrades[reward.id]
  const change = rank === limit ? value(rank) : value(rank) + ' → ' + value(rank + 1)
  return { name, effect: `${effect} ${change} · Rank ${rank}/${limit}` }
}

function tile([x, y]: Point, kind: Reward['kind'] | 'minor', state: string, name: string, status: string, effect: string) {
  const group = document.createElement('div')
  group.className = 'upgrade-tile ' + kind
  group.style.left = x + 'px'
  group.style.top = y + 'px'
  const button = document.createElement('button')
  button.className = 'node ' + state
  button.ariaLabel = [name, status, effect].join(' · ')
  if (kind === 'unit' || kind === 'spell') {
    const label = document.createElement('span')
    label.textContent = name
    button.append(label)
  }
  function inspect() {
    for (const previous of tree.querySelectorAll('.required')) previous.classList.remove('required')
    for (const key of button.dataset.requires?.split(' ') ?? []) {
      tree.querySelector(`[data-node="${key}"]`)!.classList.add('required')
    }
    details.innerHTML = `<b>${name}</b> <em>${status}</em><span>${effect}</span>`
    details.scrollTop = 0
  }
  group.onpointerenter = inspect
  group.addEventListener('focusin', inspect)
  button.onclick = inspect
  group.append(button)
  tree.append(group)
  return { button, group, inspect }
}

export function showTree(
  race: Race, rewards: Rewards, points: number, milestone: OpeningMilestone, portraits: Portraits,
  savePurchase: (purchased: Rewards, balance: number, milestone: OpeningMilestone) => void,
) {
  training.dataset.race = race
  training.querySelector('#army-name')!.textContent = races[race].name
  const { width, height, nodes, edges } = upgradeMap(race)
  tree.style.width = width + 'px'
  tree.style.height = height + 'px'
  const markers = new Map(nodes.map(node => [node.key, node]))
  let purchased = rewards
  let unspent = points
  let openingMilestone = milestone
  let choices: Reward[] = []

  function addIcon(button: HTMLButtonElement, reward: Reward) {
    if (reward.kind === 'unit') button.prepend(portrait(portraits, reward.troop))
    else button.insertAdjacentHTML('afterbegin', handbookEmblem(reward.id))
  }

  function deselect(key: string) {
    choices = choices.filter(choice => rewardKey(choice) !== key)
  }

  function drawSelection(inspectors: Map<string, () => void>) {
    selection.replaceChildren(...choices.map((reward, index) => {
      const key = rewardKey(reward)
      const remove = document.createElement('button')
      remove.dataset.remove = key
      remove.title = remove.ariaLabel = 'Remove ' + markers.get(key)!.label + ' from selection'
      addIcon(remove, reward)
      remove.onpointerenter = remove.onfocus = inspectors.get(key)!
      remove.onclick = () => {
        deselect(key)
        render()
        const next = selection.querySelectorAll('button')[Math.min(index, choices.length - 1)]
        if (next) next.focus()
        else close.focus({ preventScroll: true })
      }
      return remove
    }))
  }

  function drawNode({ node, parents }: ReturnType<typeof routes>[number]) {
    const { reward, rank, limit, available } = node
    const key = rewardKey(reward)
    const { at, ultimate } = markers.get(key)!
    const selected = choices.some(choice => rewardKey(choice) === key)
    const owned = rank - Number(selected)
    const current = { ...node, rank: owned }
    const { name, effect } = describe(race, current)
    const locked = parents.length > 0 && !parents.some(parent => parent.rank) && owned < limit
    const cost = `${upgradeCost} ${upgradeCost === 1 ? 'point' : 'points'}`
    const status = !parents.length ? 'Starter' : selected ? 'Selected · ' + cost : locked ? 'Requires ' + parents.map(parent => describe(race, parent).name).join(' or ')
      : owned === limit ? 'Learned' : available ? cost : 'Needs ' + cost
    const state = selected ? 'selected' : available ? 'available' : owned ? 'learned' : 'locked'
    const { button, group, inspect } = tile(at, reward.kind, state, name, status, effect)
    button.dataset.node = key
    if (locked) {
      button.dataset.requires = parents.map(parent => rewardKey(parent.reward)).join(' ')
    }
    if (selected || available) button.ariaPressed = String(selected)
    addIcon(button, reward)
    if (ultimate) group.classList.add('ultimate')
    if (limit > 1) {
      button.insertAdjacentHTML('beforeend', `<div class="ranks">${'<b></b>'.repeat(owned)}${selected ? '<i class="pending"></i>' : ''}${'<i></i>'.repeat(limit - rank)}</div>`)
    }
    if (selected || owned && limit === 1) {
      button.insertAdjacentHTML('beforeend', '<i>' + emblem('owned') + '</i>')
    }
    const open = () => openUpgrade(race, purchased, current, status)
    group.append(infoButton(name, open))
    button.oncontextmenu = event => {
      event.preventDefault()
      open()
    }
    button.onclick = () => {
      if (selected) deselect(key)
      else if (available) choices.push(reward)
      else return inspect()
      render()
      if (!selected) selection.scrollLeft = selection.scrollWidth
      tree.querySelector<HTMLButtonElement>(`[data-node="${key}"]`)!.focus({ preventScroll: true })
    }
    return { button, inspect, state }
  }

  function drawTree(root: TreeNode) {
    tree.innerHTML = seal(race)
    const active = new Set(['player'])
    const states = new Map<string, string>()
    const inspectors = new Map<string, () => void>()
    let first: ReturnType<typeof drawNode> | undefined
    let recruit: typeof first
    for (const route of routes(root)) {
      const entry = drawNode(route)
      const { reward, available } = route.node
      const key = rewardKey(reward)
      states.set(key, entry.state)
      if (entry.state === 'selected') inspectors.set(key, entry.inspect)
      if (route.node.rank) active.add(key)
      if (!available) continue
      first ??= entry
      if (reward.kind === 'unit' && (!recruit || reward.troop === campaignPlans[race].catalog.opening.ranged)) {
        recruit = entry
      }
    }
    drawSelection(inspectors)
    for (const { at, label, preview } of nodes) {
      if (!preview) continue
      const { kind, icon, effect } = preview
      const status = kind === 'minor' ? 'Upgrade preview' : 'Spell preview'
      const { button } = tile(at, kind, 'preview', label!, status, effect + ' Unavailable for purchase.')
      button.insertAdjacentHTML('afterbegin', emblem(icon))
      button.ariaDisabled = 'true'
    }
    const paths = edges.map(({ from, to }) => {
      const [x, y] = markers.get(from)!.at
      const [endX, endY] = markers.get(to)!.at
      const state = !states.has(to) ? 'preview' : active.has(from) ? states.get(to) : 'locked'
      const arrow = state !== 'preview' && from !== 'player' ? ' marker-mid="url(#route-tip)"' : ''
      return `<path class="${state}"${arrow} d="M${x} ${y}L${(x + endX) / 2} ${(y + endY) / 2} ${endX} ${endY}"/>`
    })
    tree.insertAdjacentHTML('afterbegin', `<svg class="branches" viewBox="0 0 ${width} ${height}" aria-hidden="true">
      <defs>
        <marker id="route-tip" markerWidth="14" markerHeight="14" refX="7" refY="7" orient="auto" markerUnits="userSpaceOnUse">
          <path d="M1 0 14 7 1 14 5 7Z" fill="context-stroke"/>
        </marker>
      </defs>
      <g transform="translate(${width / 2} ${height / 2})">
        <circle r="191" stroke-dasharray="2 12"/>
        <circle r="151"/><circle r="144" stroke-dasharray="3 7"/>
        ${Array.from({ length: 12 }, (_, i) => `<path transform="rotate(${i * 30})" d="M0 -159l5 8 -5 8 -5 -8Z"/>`).join('')}
      </g>${paths.join('')}
    </svg>`)
    return { first, recruit }
  }

  function render() {
    const army = prepareUpgrades(campaignPlans[race], purchased, unspent, choices, openingMilestone)
    choices = army.selected
    const cost = unspent - army.remaining
    counter.classList.toggle('has-points', army.remaining > 0)
    balance.textContent = String(army.remaining)
    training.querySelector('#point-label')!.textContent = army.remaining === 1 ? 'Upgrade point' : 'Upgrade points'
    const { first, recruit } = drawTree(army.tree)
    buy.disabled = cost === 0
    const teaching = training.classList.contains('teaching')
    buy.toggleAttribute('data-guide', teaching && !buy.disabled)
    const guide = teaching && buy.disabled ? recruit ?? first : undefined
    guide?.button.setAttribute('data-guide', '')
    const initial = guide ?? first
    if (initial) initial.inspect()
    else details.innerHTML = '<b>' + races[race].name + '</b><span>Inspect a unit, spell or upgrade to see its effects.</span>'
    buy.textContent = cost ? `Buy · ${cost} ${cost === 1 ? 'pt' : 'pts'}` : 'Buy'
    buy.onclick = () => {
      if (!training.open || buy.disabled) return
      savePurchase(army.draft, army.remaining, army.openingMilestone)
      openingMilestone = army.openingMilestone
      purchased = army.draft
      unspent = army.remaining
      choices = []
      render()
      close.focus({ preventScroll: true })
      if (teaching) tree.querySelector('.unit .node.available')?.scrollIntoView({ block: 'nearest', inline: 'center' })
    }
    prompt.textContent = army.complete ? 'All upgrades mastered'
      : !teaching ? ''
      : cost ? 'Press Buy to confirm.' : 'Choose a recruit or skill.'
  }
  render()
  training.showModal()
  camera.open(tree.querySelector<HTMLElement>('[data-guide]') ?? tree.querySelector('.player-seal')!)
}
