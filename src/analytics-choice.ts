import { legalLinks } from './legal.ts'
import * as text from './locale/en/privacy.ts'

export function welcome(choose: (enabled: boolean) => void, pause: (open: boolean) => void) {
  const dialog = document.createElement('dialog')
  dialog.className = 'panel'
  dialog.id = 'analytics-choice'
  dialog.setAttribute('aria-labelledby', 'welcome-title')
  dialog.innerHTML = `
    <h2 id="welcome-title">${text.welcome}</h2>
    <form autocomplete="off">
      <label><input id="accept-terms" type="checkbox" required autofocus>${text.agree}</label>
      <label><input id="allow-analytics" type="checkbox" aria-describedby="sharing-details">
        <span>${text.contribute} <b>(${text.optional})</b></span>
      </label>
      <p id="sharing-details">${text.notice}</p>
      <button class="panel" id="welcome-play" disabled>${text.play}</button>
    </form>`
  const form = dialog.querySelector('form')!
  form.before(legalLinks())
  const terms = dialog.querySelector<HTMLInputElement>('#accept-terms')!
  const sharing = dialog.querySelector<HTMLInputElement>('#allow-analytics')!
  const play = dialog.querySelector<HTMLButtonElement>('#welcome-play')!
  terms.onchange = () => { play.disabled = !terms.checked }
  dialog.oncancel = event => event.preventDefault()
  form.onsubmit = event => {
    event.preventDefault()
    if (terms.checked) choose(sharing.checked)
  }
  document.body.append(dialog)
  dialog.showModal()
  pause(true)
  return () => {
    dialog.close()
    dialog.remove()
    pause(false)
  }
}
