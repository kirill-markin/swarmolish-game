import { races, type Race } from './content/races.ts'
import { unitCatalogs, type UnitSlot } from './content/units.ts'
import { unitJob } from './content/unit-jobs.ts'
import { emblem } from './emblems.ts'
import { infoButton } from './input/info-button.ts'
import { openUpgrade } from './upgrade-handbook.ts'
import {
  cooldown, duration, openingMilestones, plans, prepareArmy, rewardKey, upgradeCost,
  type OpeningMilestone, type Reward, type Rewards, type TreeNode,
} from './progression.ts'
import { abilityLabels, spells, upgrades } from './progression-labels.ts'
import { portrait, recruitDescription, type Portraits } from './roster.ts'
import './victory.css'

const training = document.querySelector<HTMLDialogElement>('#training')!
training.insertAdjacentHTML('afterbegin', `
  <section id="preparation">
    <div class="tree-heading">
      <div>
        <h2 id="upgrade-title" tabindex="-1" autofocus>Upgrades</h2>
      </div>
      <div id="factions" role="group" aria-label="Choose your army for this run"></div>
      <div class="upgrade-meta">
        <div class="upgrade-balance" role="status">
          <strong id="upgrade-points"></strong> Upgrade points
        </div>
        <button id="close-training" class="panel dialog-close" aria-label="Close upgrades">×</button>
      </div>
    </div>
    <div id="reward-prompt" aria-live="polite"></div>
    <div id="rewards" role="group" aria-label="Upgrade tree"></div>
    <div class="training-footer">
      <div id="details" aria-live="polite"></div>
      <div class="victory-actions">
        <button id="buy-upgrades" class="panel" disabled>Buy</button>
      </div>
    </div>
  </section>`)
const close = training.querySelector<HTMLButtonElement>('#close-training')!
const buy = training.querySelector<HTMLButtonElement>('#buy-upgrades')!
const balance = training.querySelector('#upgrade-points')!
const prompt = training.querySelector('#reward-prompt')!
const tree = training.querySelector('#rewards')!
const factions = training.querySelector('#factions')!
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

export function showTree(
  race: Race, rewards: Rewards, points: number, milestone: OpeningMilestone, portraits: ReadonlyMap<Race, Portraits>,
  savePurchase: (faction: Race, purchased: Rewards, balance: number, milestone: OpeningMilestone) => void,
) {
  let faction = race
  let purchased = rewards
  let unspent = points
  let openingMilestone = milestone
  let choices: Reward[] = []
  function drawNode(node: TreeNode, parent: TreeNode | undefined) {
    const { reward, rank, limit, available } = node
    const key = rewardKey(reward)
    const selected = choices.some(choice => rewardKey(choice) === key)
    const owned = rank - Number(selected)
    const current = { ...node, rank: owned }
    const { name, effect } = describe(faction, current)
    const button = document.createElement('button')
    button.className = 'node'
    button.dataset.node = key
    const locked = parent && !parent.rank && owned < limit
    const cost = `${upgradeCost} ${upgradeCost === 1 ? 'point' : 'points'}`
    const starter = reward.kind === 'unit' && reward.troop === unitCatalogs[faction].opening.starter
    const status = starter ? 'Starter' : selected ? 'Selected · ' + cost : locked ? 'Requires ' + describe(faction, parent).name
      : owned === limit ? 'Learned' : available ? cost : `Needs ${cost}`
    button.ariaLabel = [name, status, effect].join(' · ')
    if (selected || available) button.ariaPressed = String(selected)
    button.classList.toggle('available', available && !selected)
    button.classList.toggle('learned', owned > 0)
    button.classList.toggle('locked', Boolean(locked))
    if (reward.kind === 'unit') button.append(portrait(portraits.get(faction)!, reward.troop))
    else button.innerHTML = emblem(reward.id)
    button.insertAdjacentHTML('beforeend', '<span>' + name + '</span>')
    if (reward.kind === 'unit') {
      button.classList.add('recruit')
      const caption = document.createElement('small')
      caption.textContent = status
      button.append(caption)
    } else if (locked || owned === limit) {
      button.insertAdjacentHTML('beforeend', '<i>' + emblem(locked ? 'locked' : 'owned') + '</i>')
    }
    if (limit > 1) {
      const pending = selected ? '<i class="pending"></i>' : ''
      button.insertAdjacentHTML('beforeend', '<div class="ranks">' + '<b></b>'.repeat(owned) + pending + '<i></i>'.repeat(limit - rank) + '</div>')
    }
    function inspect() {
      details.innerHTML = `<b>${name} · ${status}</b><span>${effect}</span>`
      details.scrollTop = 0
    }
    const tile = document.createElement('div')
    tile.className = 'upgrade-tile'
    tile.onpointerenter = inspect
    tile.addEventListener('focusin', inspect)
    const info = infoButton(name, () => openUpgrade(faction, purchased, current, status))
    tile.append(button, info)
    button.onclick = () => {
      if (selected) choices = choices.filter(choice => rewardKey(choice) !== key)
      else if (available) choices.push(reward)
      else return inspect()
      render()
      tree.querySelector<HTMLButtonElement>(`[data-node="${key}"]`)!.focus({ preventScroll: true })
    }
    return tile
  }

  function drawTraining(node: TreeNode, parent: TreeNode) {
    const { branch, rank, children } = node
    const group = document.createElement('div')
    group.className = 'twig'
    group.classList.toggle('learned', rank > 0)
    if (branch) group.innerHTML = '<small>' + branch + '</small>'
    group.append(drawNode(node, parent))
    if (children.length) {
      const row = document.createElement('div')
      row.className = 'fork'
      row.append(...children.map(child => drawTraining(child, node)))
      group.append(row)
    }
    return group
  }

  function drawTree(root: TreeNode) {
    const recruits = new Map<UnitSlot, HTMLElement>()
    const training = document.createElement('div')
    training.className = 'training-branches'
    function visit(node: TreeNode, parent: TreeNode | undefined) {
      if (node.reward.kind !== 'unit') {
        training.append(drawTraining(node, parent!))
        return
      }
      recruits.set(node.reward.troop, drawNode(node, parent))
      node.children.forEach(child => visit(child, node))
    }
    visit(root, undefined)
    const recruitment = document.createElement('div')
    recruitment.className = 'recruitment'
    for (const { slot } of unitCatalogs[faction].order) {
      const button = recruits.get(slot)
      if (button) recruitment.append(button)
    }
    tree.replaceChildren(recruitment, training)
  }

  function render() {
    const plan = plans[faction]
    const army = prepareArmy(plan, purchased, unspent, choices, openingMilestone)
    choices = army.selected
    const factionLocked = openingMilestone !== openingMilestones.factionChoice
    const cost = unspent - army.remaining
    balance.textContent = String(unspent)
    drawTree(army.tree)
    buy.disabled = cost === 0
    const teaching = training.classList.contains('teaching')
    buy.toggleAttribute('data-guide', teaching && !buy.disabled)
    if (teaching && buy.disabled) {
      for (const button of tree.querySelectorAll('.node.available')) button.setAttribute('data-guide', '')
    }
    buy.textContent = cost ? `Buy · ${cost} ${cost === 1 ? 'pt' : 'pts'}` : 'Buy'
    buy.onclick = () => {
      if (!training.open || buy.disabled) return
      savePurchase(faction, army.draft, army.remaining, army.openingMilestone)
      openingMilestone = army.openingMilestone
      purchased = army.draft
      unspent = army.remaining
      choices = []
      render()
      close.focus()
    }
    prompt.textContent = army.complete ? 'All upgrades mastered'
      : !teaching ? ''
      : cost ? 'Press Buy to confirm your choice.' : 'Choose a highlighted upgrade, then press Buy.'
    details.replaceChildren()
    if (factionLocked) {
      factions.textContent = races[faction].name
      factions.setAttribute('aria-label', 'Faction')
    } else {
      factions.setAttribute('aria-label', 'Choose your faction')
      for (const button of factions.querySelectorAll('button')) {
        button.ariaPressed = String(button.dataset.race === faction)
      }
    }
  }

  factions.replaceChildren()
  if (openingMilestone === openingMilestones.factionChoice) {
    for (const id of Object.keys(plans) as Race[]) {
      const button = document.createElement('button')
      button.dataset.race = id
      button.textContent = races[id].name
      button.onclick = () => {
        if (faction === id) return
        faction = id
        choices.length = 0
        render()
      }
      factions.append(button)
    }
  }
  render()
  training.showModal()
  training.scrollTop = 0
}
