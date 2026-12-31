export function bindPause(toggle: () => void) {
  document.body.insertAdjacentHTML('beforeend', `
    <button id="pause-game" class="panel" aria-keyshortcuts="Space" hidden>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path fill="currentColor" d="M3 2h4v12H3zm6 0h4v12H9z"/>
        <path fill="#79ffca" d="M4 2h2v1h2v1h2v2h2v1h2v2h-2v1h-2v2H8v1H6v1H4z"/>
      </svg>
    </button>
    <div id="pause-banner" class="panel" role="status" hidden>Paused</div>`)
  const game = document.querySelector<HTMLElement>('#game')!
  const button = document.querySelector<HTMLButtonElement>('#pause-game')!
  const banner = document.querySelector<HTMLElement>('#pause-banner')!
  button.onclick = toggle
  let current: boolean | undefined
  return (paused: boolean) => {
    if (paused === current) return
    current = paused
    game.classList.toggle('paused', paused)
    button.hidden = false
    banner.hidden = !paused
    button.dataset.paused = String(paused)
    button.ariaLabel = paused ? 'Play' : 'Pause'
    button.title = button.ariaLabel + ' (Space)'
  }
}
