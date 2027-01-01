import { inspectLabel } from '../locale/en/tools.ts'

export function infoButton(name: string, open: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.className = 'info-button'
  button.textContent = 'i'
  button.ariaLabel = inspectLabel(name)
  button.ariaHasPopup = 'dialog'
  button.setAttribute('aria-controls', 'handbook')
  button.onclick = open
  return button
}
