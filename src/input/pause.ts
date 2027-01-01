import { pausedBanner, pauseLabel, playLabel } from '../locale/en/map.ts'

export function bindPause(tools: HTMLElement, toggle: () => void) {
  tools.insertAdjacentHTML('afterbegin', `
    <button id="pause-game" class="panel" aria-keyshortcuts="Space" hidden>
      <svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
        <path d="M3 2h4v12H3zm6 0h4v12H9z"/>
        <path d="M4 2h2v1h2v1h2v2h2v1h2v2h-2v1h-2v2H8v1H6v1H4z"/>
      </svg>
    </button>`)
  document.querySelector('.game-actions')!.insertAdjacentHTML('beforebegin', `
    <div id="pause-banner" class="panel" role="status" hidden>${pausedBanner}</div>`)
  const button = tools.querySelector<HTMLButtonElement>('#pause-game')!
  const banner = document.querySelector<HTMLElement>('#pause-banner')!
  button.onclick = toggle
  let current: boolean | undefined
  return (paused: boolean) => {
    if (paused === current) return
    current = paused
    button.hidden = false
    banner.hidden = !paused
    button.dataset.paused = String(paused)
    button.dataset.tooltip = button.ariaLabel = paused ? playLabel : pauseLabel
  }
}
