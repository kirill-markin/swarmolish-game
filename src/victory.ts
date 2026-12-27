import { maxRank, ranksFor, rewardChoices, upgradeIds, upgrades, type Rewards, type Upgrade } from './progression.ts'
import type { Level } from './world.ts'
import './victory.css'

const emblems: Record<Upgrade, string> = {
  swords: `<path fill="#9bb6cb" d="M5 11h2V9h2V7h2V5h2V3h2V1h4v5h-2v2h-2v2h-2v2h-2v2H9v2H5z"/>
    <path fill="#fffbed" d="M5 11h2V9h2V7h2V5h2V3h2V1h4v2h-2v2h-2v2h-2v2h-2v2H9v2H5z"/>
    <path fill="#ffb632" d="M3 9h3v2h2v2h2v2h2v3H9v-2H7v-1H5v2H3v2H0v-3h2v-2h2v-2H3z"/>`,
  shields: `<path fill="#ffbf43" d="M9 1h2v1h4v1h4v8h-2v3h-2v2h-2v2h-2v1H9v-1H7v-2H5v-2H3v-3H1V3h4V2h4z"/>
    <path fill="#007f9e" d="M8 4h4v1h5v5h-2v3h-2v2h-2v2H9v-2H7v-2H5v-3H3V5h5z"/>
    <path fill="#6ef4ed" d="M8 4h2v12H9v-1H7v-2H5v-3H3V5h5z"/>`,
  volley: `<path fill="#64ebdb" d="M0 5h10v2H0zm3 8h7v2H3zM1 9h5v2H1z"/>
    <path fill="#fff1ce" d="M8 9h6V5h2v2h2v2h2v2h-2v2h-2v2h-2v-4H8z"/>
    <path fill="#ffba38" d="M6 7h3v2h2v2H9v2H6z"/>`,
  longbows: `<path fill="#ffb632" d="M1 2h7v2h4v2h3v3h2v4h2v6h-3v-6h-2V9h-3V6H7V5H1z"/>
    <path fill="#fff1ce" d="M3 15h2v-2h2v-2h2V9h2V7h2V5h2V2h4v4h-3v2h-2v2h-2v2h-2v2H8v2H6v2H3z"/>
    <path fill="#52e3cd" d="M1 13h3v3h3v3H1z"/>`,
  march: `<path fill="#68eada" d="M0 4h6v2H0zm2 4h4v2H2zm-2 4h5v2H0z"/>
    <path fill="#b56639" d="M8 2h8v4h-2v6h3v2h2v4H6v-6h2z"/>
    <path fill="#ffcf55" d="M7 2h10v3H7zm0 8h7v2H7zm-2 6h14v2H5z"/>
    <path fill="#fff6ca" d="M9 9h3v4H9z"/>`,
}

export const victory = document.querySelector<HTMLDialogElement>('#victory')!
const next = victory.querySelector<HTMLButtonElement>('#next')!
const prompt = victory.querySelector('#reward-prompt')!
const cards = victory.querySelector('#rewards')!
const army = victory.querySelector('#army')!
victory.oncancel = event => event.preventDefault()

export function showVictory(level: Level, rewards: Rewards, advance: (choice: Upgrade | undefined) => void) {
  const ranks = ranksFor(rewards)
  const choices = rewardChoices(level.seed, level.number, rewards)
  const last = level.number === Number.MAX_SAFE_INTEGER
  let selected: Upgrade | undefined
  next.disabled = last || choices.length > 0
  next.onclick = () => {
    if (victory.open && !next.disabled) advance(selected)
  }
  prompt.textContent = last ? 'Last level reached'
    : choices.length ? 'Choose one upgrade for this run'
    : rewards.has(level.number) ? 'Upgrade already claimed' : 'All upgrades mastered'
  army.textContent = upgradeIds.filter(id => ranks[id]).map(id => `${upgrades[id].name} ${ranks[id]}`).join(' · ')
  cards.replaceChildren(...choices.map(id => {
    const { name, effect, value } = upgrades[id]
    const rank = ranks[id]
    const card = document.createElement('label')
    card.className = 'panel reward'
    card.innerHTML = `
      <input type="radio" name="upgrade" value="${id}">
      <svg viewBox="0 0 20 20" aria-hidden="true">${emblems[id]}</svg>
      <span class="reward-name">${name}</span>
      <span>${effect}</span>
      <span class="reward-values">${value(rank)} <b>→ ${value(rank + 1)}</b></span>
      <small>Rank ${rank + 1} / ${maxRank}</small>`
    card.onchange = () => {
      selected = id
      next.disabled = false
    }
    return card
  }))
  victory.showModal()
  victory.scrollTop = 0
}
