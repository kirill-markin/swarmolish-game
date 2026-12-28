import { races, type Race } from './content/races.ts'
import { unitCatalogs, unitFor, type UnitSlot } from './content/units.ts'
import type { Location } from './generation/campaign.ts'
import { emblem } from './emblems.ts'
import {
  abilities, cooldown, duration, openingMilestones, plans, prepareArmy, rewardKey, spells, upgradeCost, upgrades,
  type OpeningMilestone, type Reward, type Rewards, type TreeNode,
} from './progression.ts'
import { portrait, recruitDescription, type Portraits } from './roster.ts'
import './victory.css'

const training = document.querySelector<HTMLDialogElement>('#training')!
training.insertAdjacentHTML('afterbegin', `
  <section id="preparation">
    <div class="tree-heading">
      <div>
        <h2 id="upgrade-title" tabindex="-1" autofocus>Upgrades</h2>
        <div id="battle-destination" hidden></div>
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
        <button id="start-battle" class="panel" hidden>Start battle
          <svg viewBox="0 0 12 14" aria-hidden="true">
            <path fill="currentColor" d="M4 0h2v2h2v2h2v2h2v2h-2v2H8v2H6v2H4v-4H0V4h4z"/>
          </svg>
        </button>
      </div>
    </div>
  </section>`)
const destination = training.querySelector<HTMLElement>('#battle-destination')!
const close = training.querySelector<HTMLButtonElement>('#close-training')!
const buy = training.querySelector<HTMLButtonElement>('#buy-upgrades')!
const start = training.querySelector<HTMLButtonElement>('#start-battle')!
const balance = training.querySelector('#upgrade-points')!
const prompt = training.querySelector('#reward-prompt')!
const tree = training.querySelector('#rewards')!
const factions = training.querySelector('#factions')!
const details = training.querySelector('#details')!
close.onclick = () => training.close()

function describe(race: Race, { reward, rank, limit }: TreeNode) {
  if (reward.kind === 'unit') return recruitDescription(race, reward.troop)
  if (reward.kind === 'ability') return abilities[reward.id]
  if (reward.kind === 'spell') {
    const { name, effect } = spells[reward.id]
    return { name, effect: `Cast for ${duration}s · ${effect} ${cooldown}s cooldown.` }
  }
  const { name, effect, value } = upgrades[reward.id]
  const change = rank === limit ? value(rank) : value(rank) + ' → ' + value(rank + 1)
  return { name, effect: `${effect} ${change} · Rank ${rank}/${limit}` }
}

export function showTree(
  expedition: Readonly<{ destination: Location, start: () => void }> | undefined,
  race: Race, rewards: Rewards, points: number, milestone: OpeningMilestone, portraits: ReadonlyMap<Race, Portraits>,
  savePurchase: (faction: Race, purchased: Rewards, balance: number, milestone: OpeningMilestone) => void,
) {
  destination.hidden = !expedition
  destination.textContent = expedition ? `${expedition.destination.name} · Difficulty ${expedition.destination.difficulty}` : ''
  start.hidden = !expedition
  start.onclick = () => {
    if (!training.open || start.disabled || !expedition) return
    training.close()
    expedition.start()
  }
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
    const { name, effect } = describe(faction, { ...node, rank: owned })
    const button = document.createElement('button')
    button.className = 'node'
    button.dataset.node = key
    const locked = parent && !parent.rank && owned < limit
    const cost = `${upgradeCost} ${upgradeCost === 1 ? 'point' : 'points'}`
    const status = selected ? cost : locked ? 'Requires ' + describe(faction, parent).name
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
      caption.textContent = reward.troop === unitCatalogs[faction].opening.starter ? 'Starter' : status
      button.append(caption)
    } else if (locked || owned === limit) {
      button.insertAdjacentHTML('beforeend', '<i>' + emblem(locked ? 'locked' : 'owned') + '</i>')
    }
    if (limit > 1) {
      const pending = selected ? '<i class="pending"></i>' : ''
      button.insertAdjacentHTML('beforeend', '<div class="ranks">' + '<b></b>'.repeat(owned) + pending + '<i></i>'.repeat(limit - rank) + '</div>')
    }
    function inspect() {
      details.innerHTML = `<b>${name} · ${selected ? 'Selected · ' : ''}${status}</b><span>${effect}</span>`
    }
    button.onfocus = inspect
    button.onpointerenter = inspect
    button.onclick = () => {
      if (selected) choices = choices.filter(choice => rewardKey(choice) !== key)
      else if (available) choices.push(reward)
      else return inspect()
      render()
      tree.querySelector<HTMLButtonElement>(`[data-node="${key}"]`)!.focus({ preventScroll: true })
    }
    return button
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

  function drawTree(root: TreeNode, ready: boolean) {
    const recruits = new Map<UnitSlot, HTMLButtonElement>()
    const training = document.createElement('div')
    training.className = 'training-branches'
    function visit(node: TreeNode, parent: TreeNode | undefined) {
      if (!ready && !node.openingUnit) return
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
    const { frontline, ranged } = plan.catalog.opening
    const army = prepareArmy(plan, purchased, unspent, choices, openingMilestone)
    choices = army.selected
    const ready = openingMilestone === openingMilestones.expeditionAvailable
    const factionLocked = openingMilestone !== openingMilestones.factionChoice
    const cost = unspent - army.remaining
    balance.textContent = String(unspent)
    drawTree(army.tree, ready)
    start.disabled = !ready || cost > 0
    buy.disabled = cost === 0
    buy.textContent = cost ? `Buy · ${cost} ${cost === 1 ? 'pt' : 'pts'}` : 'Buy'
    buy.onclick = () => {
      if (!training.open || buy.disabled) return
      savePurchase(faction, army.draft, army.remaining, army.openingMilestone)
      openingMilestone = army.openingMilestone
      purchased = army.draft
      unspent = army.remaining
      choices = []
      render()
      const afterPurchase = expedition && !start.disabled ? start : close
      afterPurchase.focus()
    }
    const melee = unitFor(faction, frontline).name
    const bows = unitFor(faction, ranged).name
    prompt.textContent = !ready
      ? `${factionLocked ? '' : 'Choose a faction. '}Recruit ${melee} and ${bows} for your first expedition.`
      : expedition && cost ? 'Buy your selected upgrades or clear the selection to start battle.'
      : army.complete ? 'All upgrades mastered' : ''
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
