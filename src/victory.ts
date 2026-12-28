import { races, type Race } from './content/races.ts'
import { troop } from './content/creatures.ts'
import type { Location } from './generation/campaign.ts'
import { emblem } from './emblems.ts'
import {
  abilities, armyFor, cooldown, duration, plans, prepareArmy, spells, upgradeCost, upgrades,
  type Reward, type Rewards, type TreeNode,
} from './progression.ts'
import { portrait, portraits } from './roster.ts'
import './victory.css'

const training = document.querySelector<HTMLDialogElement>('#training')!
const destination = training.querySelector<HTMLElement>('#battle-destination')!
const back = training.querySelector<HTMLButtonElement>('#back')!
const buy = training.querySelector<HTMLButtonElement>('#buy-upgrades')!
const start = training.querySelector<HTMLButtonElement>('#start-battle')!
const balance = training.querySelector('#upgrade-points')!
const prompt = training.querySelector('#reward-prompt')!
const tree = training.querySelector('#rewards')!
const factions = training.querySelector('#factions')!
const details = training.querySelector('#details')!
back.onclick = () => training.close()

function describe({ reward, rank, limit }: TreeNode) {
  if (reward.kind === 'unit') return portraits[reward.troop]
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
  race: Race, rewards: Rewards, points: number, sheet: HTMLCanvasElement,
  savePurchase: (faction: Race, purchased: Rewards, balance: number) => void,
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
  let choices: Reward[] = []

  function draw(node: TreeNode, parent: TreeNode | undefined): HTMLElement {
    const { branch, reward, rank, limit, available, children } = node
    const selected = choices.includes(reward)
    const owned = rank - Number(selected)
    const { name, effect } = describe({ ...node, rank: owned })
    const group = document.createElement('div')
    group.className = 'twig'
    group.style.flexGrow = String(Math.max(1, children.length))
    if (branch) group.innerHTML = '<small>' + branch + '</small>'
    const button = document.createElement('button')
    button.className = 'node'
    button.dataset.node = reward.kind === 'unit' ? portraits[reward.troop].id : reward.id
    const locked = parent && !parent.rank
    const cost = `${upgradeCost} ${upgradeCost === 1 ? 'point' : 'points'}`
    const status = selected ? cost : locked ? 'Requires ' + describe(parent).name
      : owned === limit ? 'Learned' : available ? cost : `Needs ${cost}`
    button.ariaLabel = [name, status, effect].join(' · ')
    if (selected || available) button.ariaPressed = String(selected)
    if (available && !selected) button.classList.add('available')
    if (owned) group.classList.add('learned')
    if (locked) group.classList.add('locked')
    if (reward.kind === 'unit') button.append(portrait(sheet, reward.troop))
    else button.innerHTML = emblem(reward.id)
    button.insertAdjacentHTML('beforeend', '<span>' + name + '</span>')
    if (locked || owned === limit) {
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
      if (selected) choices = choices.filter(choice => choice !== reward)
      else if (available) choices.push(reward)
      else return inspect()
      render()
      tree.querySelector<HTMLButtonElement>(`[data-node="${button.dataset.node}"]`)!.focus({ preventScroll: true })
    }
    group.append(button)
    if (children.length) {
      const row = document.createElement('div')
      row.className = 'fork'
      row.append(...children.map(child => draw(child, node)))
      group.append(row)
    }
    return group
  }

  function render() {
    const army = prepareArmy(plans[faction], purchased, unspent, choices)
    choices = army.selected
    const ready = armyFor(plans[faction], purchased).roster.includes(troop.archer)
    const cost = unspent - army.remaining
    balance.textContent = String(unspent)
    tree.replaceChildren(draw(army.tree, undefined))
    start.disabled = !ready || cost > 0
    buy.disabled = cost === 0
    buy.textContent = cost ? `Buy · ${cost} ${cost === 1 ? 'pt' : 'pts'}` : 'Buy'
    buy.onclick = () => {
      if (!training.open || buy.disabled) return
      savePurchase(faction, army.draft, army.remaining)
      purchased = army.draft
      unspent = army.remaining
      choices = []
      render()
      const afterPurchase = expedition ? start : back
      afterPurchase.focus({ preventScroll: true })
    }
    prompt.textContent = !ready ? cost ? 'Buy Archers to unlock your first expedition.' : 'Choose a faction and select Archers.'
      : expedition && cost ? 'Buy your selected upgrades or clear the selection to start battle.'
      : army.complete ? 'All upgrades mastered'
      : ''
    details.innerHTML = !ready ? '<b>Archers</b><span>' + describe(army.tree).effect + '</span>' : ''
    if (ready) {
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
  if (!purchased.length) {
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
