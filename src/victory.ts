import { races, type Race } from './content/races.ts'
import { armyUnit, armyUnitFor, unitFor } from './content/units.ts'
import { unitJob } from './content/unit-jobs.ts'
import { emblem, handbookEmblem } from './emblems.ts'
import { infoButton } from './input/info-button.ts'
import { openRecall, openUpgrade } from './upgrade-handbook.ts'
import {
  cooldown, duration, rewardKey, upgradeCost,
  type OpeningMilestone, type Reward, type Rewards, type TreeNode,
} from './progression.ts'
import { abilityLabels, spells, upgrades } from './progression-labels.ts'
import { recallSkills } from './recall.ts'
import { portrait, recruitDescription, type Portraits } from './roster.ts'
import { campaignPlans, prepareUpgrades, routes, type Route } from './upgrade-draft.ts'
import { bindUpgradeCamera } from './input/upgrade-camera.ts'
import { height, upgradeMap, width, wizardSkills, type Marker } from './upgrade-layout.ts'
import { branches } from './upgrade-trees/index.ts'
import type { Point } from './upgrade-trees/definition.ts'
import { seal } from './upgrade-seal.ts'
import './victory.css'

const training = document.querySelector<HTMLDialogElement>('#training')!
training.insertAdjacentHTML('afterbegin', `
  <section id="preparation">
    <div class="tree-heading">
      <h2 id="upgrade-title" tabindex="-1" autofocus>Upgrades</h2>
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
const checkmark = '<i>' + emblem('owned') + '</i>'
close.onclick = () => training.close()

function describe(race: Race, { reward, rank, limit }: TreeNode) {
  if (reward.kind === 'unit') {
    const unit = armyUnit(race, reward.troop)
    const details = recruitDescription(unit.race, unit.slot, unitJob(unit.race, unit.slot))
    const limits = unitFor(unit.race, unit.slot).summonLimits
    if (!limits) return { ...details, effect: 'Unlimited. ' + details.effect }
    const change = rank && rank < limit ? limits[rank - 1] + ' → ' + limits[rank] : limits[Math.max(0, rank - 1)]
    return { ...details, effect: `World limit ${change} · ${details.effect}` }
  }
  if (reward.kind === 'ability') return abilityLabels[reward.id]
  if (reward.kind === 'spell') {
    const { name, effect } = spells[reward.id]
    return { name, effect: `Cast for ${duration}s · ${effect} ${cooldown}s cooldown.` }
  }
  const { name, effect, value } = upgrades[reward.id]
  const change = rank === limit ? value(rank) : value(rank) + ' → ' + value(rank + 1)
  return { name, effect: `${effect} ${change} · Rank ${rank}/${limit}` }
}

function tile(sector: HTMLElement, [x, y]: Point, kind: Reward['kind'] | 'minor', state: string, name: string, status: string, effect: string) {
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
      sector.querySelector(`[data-node="${key}"]`)!.classList.add('required')
    }
    details.innerHTML = `<b>${name}</b> <em>${status}</em><span>${effect}</span>`
    details.scrollTop = 0
  }
  group.onpointerenter = event => {
    if (event.pointerType !== 'mouse' || event.buttons) return
    group.classList.add('hovered')
    inspect()
  }
  group.onpointerleave = event => {
    if (event.pointerType === 'mouse') group.classList.remove('hovered')
  }
  group.addEventListener('focusin', inspect)
  button.onclick = () => {
    if (document.activeElement === button) inspect()
    else button.focus({ preventScroll: true })
  }
  group.append(button)
  sector.append(group)
  function handbook(open: () => void) {
    group.append(infoButton(name, open))
    button.oncontextmenu = event => {
      event.preventDefault()
      open()
    }
  }
  return { button, group, inspect, handbook }
}

export function showTree(
  race: Race, rewards: Rewards, points: number, milestone: OpeningMilestone,
  portraits: Record<Race, Portraits>, starter: ImageBitmap,
  savePurchase: (purchased: Rewards, balance: number, milestone: OpeningMilestone) => void,
) {
  tree.replaceChildren(seal(race, starter))
  for (const { key, at } of wizardSkills) {
    const { name, effect, icon } = recallSkills[key]
    const { button, handbook } = tile(tree, at, 'spell', 'learned', name, 'Learned', effect)
    button.dataset.node = key
    button.insertAdjacentHTML('afterbegin', icon + checkmark)
    handbook(() => openRecall(key))
  }
  const sectors = branches(race).map(branch => {
    const sector = document.createElement('div')
    sector.dataset.sector = branch
    sector.setAttribute('role', 'group')
    sector.ariaLabel = branch === 'army' ? 'Army' : races[branch].name
    tree.append(sector)
    const { nodes, edges } = upgradeMap(race, branch)
    return { sector, nodes, edges, markers: new Map(nodes.map(node => [node.key, node])) }
  })
  tree.style.width = width + 'px'
  tree.style.height = height + 'px'

  let purchased = rewards
  let unspent = points
  let openingMilestone = milestone
  let choices: Reward[] = []

  function addIcon(button: HTMLButtonElement, reward: Reward) {
    if (reward.kind === 'unit') {
      const unit = armyUnit(race, reward.troop)
      button.prepend(portrait(portraits[unit.race], unit.slot))
    } else button.insertAdjacentHTML('afterbegin', handbookEmblem(reward.id))
  }

  function deselect(key: string) {
    choices = choices.filter(choice => rewardKey(choice) !== key)
  }

  function drawSelection(inspectors: Map<string, ReturnType<typeof drawNode>>) {
    selection.replaceChildren(...choices.map((reward, index) => {
      const key = rewardKey(reward)
      const remove = document.createElement('button')
      remove.dataset.remove = key
      remove.title = remove.ariaLabel = 'Remove ' + inspectors.get(key)!.name + ' from selection'
      addIcon(remove, reward)
      const { inspect } = inspectors.get(key)!
      remove.onpointerenter = event => {
        if (event.pointerType === 'mouse' && !event.buttons) inspect()
      }
      remove.onfocus = inspect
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

  function drawNode(sector: HTMLElement, { node, parents }: Route, marker: Marker) {
    const { reward, rank, limit, available } = node
    const key = rewardKey(reward)
    const { at, ultimate } = marker
    const selected = choices.some(choice => rewardKey(choice) === key)
    const owned = rank - Number(selected)
    const current = { ...node, rank: owned }
    const { name, effect } = describe(race, current)
    const locked = !owned && parents.length > 0 && !parents.some(parent => parent.rank)
    const cost = `${upgradeCost} ${upgradeCost === 1 ? 'point' : 'points'}`
    const starter = reward.kind === 'unit' && reward.troop === campaignPlans[race].catalog.opening.starter
    const increasing = reward.kind === 'unit' && owned > 0 && owned < limit
    const status = starter ? 'Starter' : selected ? 'Selected · ' + cost
      : increasing ? 'Raise limit · ' + cost
      : locked ? 'Requires ' + parents.map(parent => describe(race, parent).name).join(' or ')
      : owned === limit ? 'Learned' : available ? cost : 'Needs ' + cost
    const state = selected ? 'selected' : available ? 'available' : owned ? 'learned' : 'locked'
    const { button, group, inspect, handbook } = tile(sector, at, reward.kind, state, name, status, effect)
    button.dataset.node = key
    if (reward.kind === 'unit' && !parents.length) {
      group.classList.add('starter')
      group.insertAdjacentHTML('beforeend', `<strong>${sector.ariaLabel}</strong>`)
    }
    if (locked) {
      button.dataset.requires = parents.map(parent => rewardKey(parent.reward)).join(' ')
    }
    if (selected || available) button.ariaPressed = String(selected)
    addIcon(button, reward)
    if (ultimate) group.classList.add('ultimate')
    if (reward.kind === 'unit' && owned && !selected) {
      const limits = armyUnitFor(race, reward.troop).summonLimits
      if (limits) button.insertAdjacentHTML('beforeend', `<strong class="unit-limit">${limits[rank - 1]}</strong>`)
    }
    if (limit > 1) {
      button.insertAdjacentHTML('beforeend', `<div class="ranks">${'<b></b>'.repeat(owned)}${selected ? '<i class="pending"></i>' : ''}${'<i></i>'.repeat(limit - rank)}</div>`)
    }
    if (selected || (owned && limit === 1)) {
      button.insertAdjacentHTML('beforeend', checkmark)
    }
    handbook(() => openUpgrade(race, purchased, current, status))
    if (selected || available) button.onclick = () => {
      if (selected) deselect(key)
      else choices.push(reward)
      render()
      if (!selected) selection.scrollLeft = selection.scrollWidth
      sector.querySelector<HTMLButtonElement>(`[data-node="${key}"]`)!.focus({ preventScroll: true })
    }
    return { button, inspect, state, name }
  }

  function drawTree({ sector, nodes, edges, markers }: typeof sectors[number], pathsByKey: ReadonlyMap<string, Route>,
    inspectors: Map<string, ReturnType<typeof drawNode>>) {
    sector.replaceChildren()
    const active = new Set(['player'])
    for (const marker of nodes) {
      if (marker.preview || marker.key === 'player') continue
      const route = pathsByKey.get(marker.key)!
      const entry = drawNode(sector, route, marker)
      inspectors.set(marker.key, entry)
      if (route.node.rank) active.add(marker.key)
    }
    if (sector.dataset.sector === 'army') sector.insertAdjacentHTML('beforeend', '<strong>Army</strong>')
    for (const { at, label, preview } of nodes) {
      if (!preview) continue
      const { kind, icon, effect } = preview
      const status = kind === 'minor' ? 'Upgrade preview' : 'Spell preview'
      const { button } = tile(sector, at, kind, 'preview', label!, status, effect + ' Unavailable for purchase.')
      button.insertAdjacentHTML('afterbegin', emblem(icon))
      button.ariaDisabled = 'true'
    }
    const paths = edges.map(({ from, to }) => {
      const [x, y] = markers.get(from)!.at
      const [endX, endY] = markers.get(to)!.at
      const target = inspectors.get(to)
      const state = !target ? 'preview' : active.has(from) ? target.state : 'locked'
      const minor = markers.get(to)!.preview?.kind === 'minor'
      const arrow = state !== 'preview' && from !== 'player' ? ' marker-mid="url(#route-tip)"' : ''
      return `<path class="${state}${minor ? ' minor' : ''}"${arrow} d="M${x} ${y}L${(x + endX) / 2} ${(y + endY) / 2} ${endX} ${endY}"/>`
    })
    sector.insertAdjacentHTML('afterbegin', `<svg class="branches" viewBox="0 0 ${width} ${height}" aria-hidden="true">${paths.join('')}</svg>`)
  }

  function render() {
    const army = prepareUpgrades(campaignPlans[race], purchased, unspent, choices, openingMilestone)
    choices = army.selected
    const cost = unspent - army.remaining
    counter.classList.toggle('has-points', army.remaining > 0)
    balance.textContent = String(army.remaining)
    training.querySelector('#point-label')!.textContent = army.remaining === 1 ? 'Upgrade point' : 'Upgrade points'
    const pathsByKey = routes(army.trees)
    const inspectors = new Map<string, ReturnType<typeof drawNode>>()
    for (const sector of sectors) drawTree(sector, pathsByKey, inspectors)
    drawSelection(inspectors)
    const available = [...pathsByKey.values()].filter(({ node }) => node.available)
    const ranged = campaignPlans[race].catalog.opening.ranged
    const recruit = available.find(({ node }) => !node.rank && node.reward.kind === 'unit' && node.reward.troop === ranged)
      ?? available.find(({ node }) => !node.rank && node.reward.kind === 'unit')
    buy.disabled = cost === 0
    const teaching = training.classList.contains('teaching')
    buy.toggleAttribute('data-guide', teaching && !buy.disabled)
    const guiding = teaching && buy.disabled
    const first = guiding && recruit ? recruit : available[0]
    if (first) {
      const initial = inspectors.get(rewardKey(first.node.reward))!
      if (guiding) initial.button.setAttribute('data-guide', '')
      initial.inspect()
    } else details.innerHTML = '<b>Army</b><span>Inspect a unit, spell or upgrade to see its effects.</span>'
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
