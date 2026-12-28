import { readinessWarning } from './battle-readiness.ts'
import type { armyFor } from './progression.ts'
import type { GameSnapshot, Level } from './world.ts'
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
    <dt id="result-recruit-label" hidden>Recruit earned</dt><dd id="result-recruit" hidden></dd>
  </dl>
  <p id="result-error" role="alert"></p>
  <p id="replay-readiness"></p>
  <div class="menu-actions">
    <button id="replay-result" class="panel" aria-describedby="replay-readiness">
      <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M7 2h7v2h3v3h2v7h-2v3h-3v2H6v-2H3v-3H1v-2h4v2h2v2h6v-2h2V8h-2V6H8v2h2v2H1V1h2v3h2V3h2z"/></svg>
      Replay
    </button>
    <button id="accept-result" class="panel" autofocus>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M1 9h4v3h3V9h3V6h3V3h5v5h-3v3h-3v3h-3v3H6v-2H4v-2H1z"/></svg>
      <span></span>
    </button>
  </div>`
document.body.append(dialog)
dialog.oncancel = event => event.preventDefault()

const accept = dialog.querySelector<HTMLButtonElement>('#accept-result')!
const acceptLabel = accept.querySelector('span')!
const replay = dialog.querySelector<HTMLButtonElement>('#replay-result')!
const error = dialog.querySelector('#result-error')!

export function showBattleResult(site: string, outcome: BattleOutcome, points: number, recruit: string | undefined,
  seconds: number, snapshot: GameSnapshot | undefined, battle: Readonly<{ level: Level, army: ReturnType<typeof armyFor> }>,
  restart: () => Promise<boolean>, confirm: () => void): void {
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
  const earned = dialog.querySelector<HTMLElement>('#result-recruit')!
  earned.textContent = recruit ?? ''
  earned.hidden = dialog.querySelector<HTMLElement>('#result-recruit-label')!.hidden = recruit === undefined
  error.textContent = ''
  dialog.querySelector('#replay-readiness')!.textContent = readinessWarning(battle.level, battle.army)
  acceptLabel.textContent = won ? 'Accept victory' : 'Accept defeat'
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
