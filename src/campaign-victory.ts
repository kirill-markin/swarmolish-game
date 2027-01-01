import type { KingdomStats } from './kingdom-stats.ts'
import * as text from './locale/en/campaign-victory.ts'
import { formatNumber } from './locale/en/format.ts'
import { groups, temporaryStats } from './locale/en/kingdom.ts'
import './campaign-victory.css'

export function showCampaignVictory(dialog: HTMLDialogElement, stats: KingdomStats, settlements: number, newGame: () => void): void {
  const totals = stats.totals()
  function row(label: string, value: number) {
    return `<div><dt>${label}</dt><dd>${formatNumber(value)}</dd></div>`
  }
  const counters = ['summoned', 'fallen', 'killed', 'destroyed'] as const
  dialog.innerHTML = `
    <h2 id="campaign-victory-title">${text.title}</h2>
    <p id="campaign-victory-description">${text.description}</p>
    <dl>
      ${row(text.captured, settlements)}
      ${counters.map(key => {
        let total = 0
        for (const [name, value] of totals) if (name.startsWith(key + ':')) total += value
        return row(groups[key], total)
      }).join('')}
    </dl>
    ${stats.persistent ? '' : `<small>${temporaryStats}</small>`}
    <div class="victory-actions">
      <form class="notice" method="dialog">
        <button id="continue-playing" class="panel" autofocus>${text.continuePlaying}</button>
      </form>
      <button id="new-game" class="panel" type="button" aria-haspopup="dialog" aria-controls="reset-confirmation">${text.newGame}</button>
    </div>`
  dialog.querySelector<HTMLButtonElement>('#new-game')!.onclick = newGame
  dialog.showModal()
}
