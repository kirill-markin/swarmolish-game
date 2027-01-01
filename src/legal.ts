import { terms, privacyPolicy } from './locale/en/legal.ts'
import * as text from './locale/en/privacy.ts'
import './legal.css'

export function legalLinks() {
  const links = document.createElement('div')
  links.className = 'legal-links'
  for (const [title, body] of [[text.terms, terms], [text.policy, privacyPolicy]]) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = title
    button.setAttribute('aria-haspopup', 'dialog')
    button.onclick = () => {
      const dialog = document.createElement('dialog')
      dialog.id = 'legal-document'
      dialog.className = 'panel'
      dialog.setAttribute('aria-labelledby', 'legal-title')
      dialog.innerHTML = `
        <div class="menu-heading">
          <h2 id="legal-title">${title}</h2>
          <form method="dialog"><button class="panel dialog-close" aria-label="${text.close}" autofocus>×</button></form>
        </div>
        <article tabindex="0">${body}</article>`
      dialog.onclose = () => dialog.remove()
      links.append(dialog)
      dialog.showModal()
    }
    links.append(button)
  }
  return links
}
