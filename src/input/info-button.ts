export function infoButton(name: string, open: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.className = 'info-button'
  button.textContent = 'i'
  button.ariaLabel = `Inspect ${name}`
  button.ariaHasPopup = 'dialog'
  button.setAttribute('aria-controls', 'handbook')
  button.onclick = open
  return button
}
