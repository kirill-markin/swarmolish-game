import { races, type Race } from './content/races.ts'
import { showMap } from './campaign.ts'
import type { Location } from './generation/campaign.ts'
import { emblem } from './emblems.ts'
import {
  abilities, cooldown, duration, plans, prepareArmy, spells, upgrades,
  type Reward, type Rewards, type TreeNode,
} from './progression.ts'
import { portrait, portraits } from './roster.ts'
import type { Level } from './world.ts'
import './victory.css'

export const victory = document.querySelector<HTMLDialogElement>('#victory')!
const campaign = victory.querySelector<HTMLElement>('#campaign')!
const preparation = victory.querySelector<HTMLElement>('#preparation')!
const title = victory.querySelector<HTMLElement>('#battle-title')!
const back = victory.querySelector<HTMLButtonElement>('#back')!
const undo = victory.querySelector<HTMLButtonElement>('#undo')!
const next = victory.querySelector<HTMLButtonElement>('#next')!
const prompt = victory.querySelector('#reward-prompt')!
const tree = victory.querySelector('#rewards')!
const factions = victory.querySelector('#factions')!
const details = victory.querySelector('#details')!
victory.oncancel = event => {
  event.preventDefault()
  if (!preparation.hidden) back.click()
}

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

type Advance = (site: Location, level: Level, faction: Race, army: ReturnType<typeof prepareArmy>) => void

export function showVictory(
  run: number, trail: readonly Location[], race: Race, rewards: Rewards, points: readonly number[],
  sheet: HTMLCanvasElement, advance: Advance,
) {
  preparation.hidden = true
  campaign.hidden = false
  showMap(run, trail, (site, battle) => {
    campaign.hidden = true
    preparation.hidden = false
    title.textContent = site.name
    back.onclick = () => {
      preparation.hidden = true
      campaign.hidden = false
      victory.scrollTop = 0
      campaign.querySelector<HTMLButtonElement>(`[data-seed="${site.seed}"]`)!.focus()
    }
    showTree(race, rewards, points, sheet, (faction, army) => advance(site, battle, faction, army))
    title.focus()
    victory.scrollTop = 0
  })
  victory.showModal()
  victory.scrollTop = 0
}

function showTree(
  race: Race, rewards: Rewards, points: readonly number[], sheet: HTMLCanvasElement,
  confirm: (faction: Race, army: ReturnType<typeof prepareArmy>) => void,
) {
  const first = !rewards.size
  let faction = race
  const choices: Reward[] = []
  undo.onclick = () => {
    choices.pop()
    render()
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
    if (available) button.classList.add('available')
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
      details.innerHTML = `<b>${name} · ${status}</b><span>${effect}</span>`
    }
    button.onfocus = inspect
    button.onpointerenter = inspect
    button.onclick = () => {
      if (!available) return inspect()
      choices.push(reward)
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
    const army = prepareArmy(plans[faction], rewards, points, choices)
    tree.replaceChildren(draw(army.tree, undefined))
    next.disabled = !army.ready
    next.onclick = () => {
      if (victory.open && !preparation.hidden && army.ready) confirm(faction, army)
    }
    undo.hidden = !choices.length
    const count = army.remaining.length
    prompt.textContent = !army.ready ? 'Pick a faction for this run · Recruit Archers'
      : army.complete ? 'All upgrades mastered'
      : !count ? choices.length ? 'Ready · Battle confirms your upgrades' : 'No points left'
      : count + (count === 1 ? ' point' : ' points') + ' · Spend now or save for later'
    details.innerHTML = !army.ready ? '<b>Archers</b><span>' + describe(army.tree).effect + '</span>'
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
        choices.length = 0
        render()
      }
      factions.append(button)
    }
  } else factions.textContent = races[faction].name + ' · Upgrade tree'
  render()
}
