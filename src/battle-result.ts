import type { GameSnapshot } from './world.ts'
import './battle-result.css'

export type BattleOutcome = 'victory' | 'defeat'

const dialog = document.createElement('dialog')
dialog.id = 'battle-result'
dialog.className = 'panel'
dialog.setAttribute('closedby', 'none')
dialog.setAttribute('aria-labelledby', 'result-title')
dialog.setAttribute('aria-describedby', 'result-site')
dialog.innerHTML = `
  <h2 id="result-title"></h2>
  <p id="result-site"></p>
  <dl>
    <dt>Battle time</dt><dd id="result-time"></dd>
    <dt>Troops standing</dt><dd id="result-standing"></dd>
    <dt>Troops lost</dt><dd id="result-lost"></dd>
    <dt>Hits landed</dt><dd id="result-hits"></dd>
    <dt>Upgrade points</dt><dd id="result-points"></dd>
  </dl>
  <p id="result-error" role="alert"></p>
  <div class="menu-actions">
    <button id="accept-result" class="panel" autofocus></button>
    <button id="replay-result" class="panel">Replay</button>
  </div>`
document.body.append(dialog)
dialog.oncancel = event => event.preventDefault()

const accept = dialog.querySelector<HTMLButtonElement>('#accept-result')!
const replay = dialog.querySelector<HTMLButtonElement>('#replay-result')!
const error = dialog.querySelector('#result-error')!

export function showBattleResult(site: string, outcome: BattleOutcome, points: number, seconds: number,
  snapshot: GameSnapshot | undefined, restart: () => Promise<boolean>, confirm: () => void): void {
  const won = outcome === 'victory'
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  dialog.dataset.outcome = outcome
  dialog.querySelector('#result-title')!.textContent = won ? 'Victory' : 'Defeat'
  dialog.querySelector('#result-site')!.textContent = site
  dialog.querySelector('#result-time')!.textContent = time
  dialog.querySelector('#result-standing')!.textContent = String(snapshot?.count ?? 0)
  dialog.querySelector('#result-lost')!.textContent = String(snapshot?.casualties ?? 0)
  dialog.querySelector('#result-hits')!.textContent = String(snapshot?.hits ?? 0)
  dialog.querySelector('#result-points')!.textContent = points ? `+${points}` : '0'
  error.textContent = ''
  accept.textContent = won ? 'Accept victory' : 'Accept defeat'
  accept.onclick = () => {
    dialog.close()
    confirm()
  }
  replay.onclick = async () => {
    accept.disabled = replay.disabled = true
    error.textContent = ''
    try {
      if (await restart()) dialog.close()
    } catch (reason) {
      error.textContent = reason instanceof Error ? reason.message : String(reason)
    } finally {
      accept.disabled = replay.disabled = false
      if (dialog.open) replay.focus()
    }
  }
  dialog.showModal()
}
