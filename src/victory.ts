import { races, type Race } from './content/races.ts'
import { emblem } from './emblems.ts'
import {
  abilities, cooldown, duration, plans, spells, upgrades, upgradeTree,
  type Reward, type Rewards, type TreeNode,
} from './progression.ts'
import { portrait, portraits } from './roster.ts'
import type { Level } from './world.ts'
import './victory.css'

export const victory = document.querySelector<HTMLDialogElement>('#victory')!
const next = victory.querySelector<HTMLButtonElement>('#next')!
const prompt = victory.querySelector('#reward-prompt')!
const tree = victory.querySelector('#rewards')!
const factions = victory.querySelector('#factions')!
const details = victory.querySelector('#details')!
victory.oncancel = event => event.preventDefault()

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

export function showVictory(
  level: Level, race: Race, rewards: Rewards, sheet: HTMLCanvasElement,
  advance: (choice: Reward | undefined, faction: Race) => void,
) {
  const last = level.number === Number.MAX_SAFE_INTEGER
  const first = !rewards.size && !last
  let faction = race
  let selected: HTMLButtonElement | undefined
  let choice: Reward | undefined
  next.onclick = () => {
    if (victory.open && !next.disabled) advance(choice, faction)
  }

  function draw(node: TreeNode, parent: TreeNode | undefined): HTMLElement {
    const { branch, reward, rank, limit, available, children } = node
    const { name, effect } = describe(node)
    const group = document.createElement('div')
    group.className = 'twig'
    group.style.flexGrow = String(Math.max(1, children.length))
    if (branch) group.innerHTML = '<small>' + branch + '</small>'
    const button = document.createElement('button')
    button.className = 'node'
    button.dataset.node = reward.kind === 'unit' ? portraits[reward.troop].id : reward.id
    const locked = parent && !parent.rank
    const status = locked ? 'Requires ' + describe(parent).name
      : rank === limit ? 'Learned' : available ? 'Available' : 'No points'
    button.ariaLabel = [name, status, effect].join(' · ')
    if (available) button.ariaPressed = 'false'
    if (rank) group.classList.add('learned')
    if (locked) group.classList.add('locked')
    if (reward.kind === 'unit') button.append(portrait(sheet, reward.troop))
    else button.innerHTML = emblem(reward.id)
    button.insertAdjacentHTML('beforeend', '<span>' + name + '</span>')
    if (locked || rank === limit) {
      button.insertAdjacentHTML('beforeend', '<i>' + emblem(locked ? 'locked' : 'owned') + '</i>')
    }
    if (limit > 1) {
      button.insertAdjacentHTML('beforeend', '<div class="ranks">' + '<b></b>'.repeat(rank) + '<i></i>'.repeat(limit - rank) + '</div>')
    }
    function inspect() {
      const state = selected === button ? 'Selected' : status
      details.innerHTML = `<b>${name} · ${state}</b><span>${effect}</span>`
    }
    button.onfocus = inspect
    button.onpointerenter = inspect
    button.onclick = () => {
      if (available) {
        if (selected) selected.ariaPressed = 'false'
        selected = button
        choice = reward
        button.ariaPressed = 'true'
        next.disabled = false
        prompt.textContent = name + ' selected · Next Level confirms'
      }
      inspect()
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
    const root = upgradeTree(plans[faction], level.number, rewards)
    tree.replaceChildren(draw(root, undefined))
    const available = tree.querySelector('[aria-pressed]')
    selected = undefined
    choice = undefined
    next.disabled = last || !!available
    prompt.textContent = last ? 'Last level reached'
      : rewards.has(level.number) ? 'Upgrade already claimed'
      : !available ? 'All upgrades mastered'
      : first ? 'Pick a faction for this run · Recruit Archers'
      : '1 point · Choose an upgrade'
    details.innerHTML = first ? '<b>Archers</b><span>' + describe(root).effect + '</span>'
      : '<b>' + races[faction].name + ' · Upgrade tree</b><span>Inspect a skill to see its effect and requirements.</span>'
    for (const button of factions.querySelectorAll('button')) {
      button.ariaPressed = String(button.dataset.race === faction)
    }
  }

  factions.replaceChildren()
  if (first) {
    for (const id of Object.keys(plans) as Race[]) {
      const button = document.createElement('button')
      button.dataset.race = id
      button.textContent = races[id].name
      button.onclick = () => {
        if (faction === id) return
        faction = id
        render()
      }
      factions.append(button)
    }
  } else factions.textContent = races[faction].name + ' · Upgrade tree'
  render()
  victory.showModal()
  victory.scrollTop = 0
}
