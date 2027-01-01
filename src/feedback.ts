import { device } from './device.ts'
import * as text from './locale/en/feedback.ts'
import styles from './feedback.css?inline'

const allowReply = import.meta.env.VITE_SWARM_FEEDBACK_EMAIL === 'true'

function screenshot() {
  const scale = Math.min(1, 1280 / Math.max(innerWidth, innerHeight))
  const image = document.createElement('canvas')
  image.width = Math.round(innerWidth * scale)
  image.height = Math.round(innerHeight * scale)
  const ctx = image.getContext('2d', { alpha: false })!
  ctx.scale(scale, scale)
  ctx.fillStyle = getComputedStyle(document.querySelector('#campaign')!).backgroundColor
  ctx.fillRect(0, 0, innerWidth, innerHeight)
  // Composite game pixels only. The WebGL layer must be copied in the same frame as the render.
  const terrain = [...document.querySelectorAll<HTMLElement>('#lands > canvas, #lands > .ready')]
    .map(node => ({ node, order: Number.parseInt(getComputedStyle(node).zIndex) || 0 }))
    .sort((a, b) => a.order - b.order)
    .flatMap(({ node }) => node instanceof HTMLCanvasElement ? [node] : [...node.querySelectorAll('canvas')])
  const actors = document.querySelectorAll<HTMLCanvasElement>('#plane > canvas, #battle-layer canvas, body > #ground, body > #actors')
  for (const canvas of [...terrain, ...actors]) {
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height || !canvas.width || !canvas.height || rect.right <= 0 || rect.bottom <= 0
      || rect.top >= innerHeight || rect.left >= innerWidth) continue
    const style = getComputedStyle(canvas)
    if (style.visibility !== 'visible' || !Number(style.opacity)) continue
    ctx.globalAlpha = Number(style.opacity)
    ctx.drawImage(canvas, rect.left, rect.top, rect.width, rect.height)
  }
  for (const quality of [.84, .66, .48, .3]) {
    const data = image.toDataURL('image/jpeg', quality)
    if (data.startsWith('data:image/jpeg;base64,') && data.length <= 400_000) return data
  }
  throw new Error('Cannot encode game screenshot within the upload limit.')
}

function bindFeedback() {
  const style = document.createElement('style')
  style.textContent = styles
  document.head.append(style)
  const button = document.createElement('button')
  button.id = 'feedback'
  document.querySelector('.game-actions')!.append(button)
  const report = document.createElement('button')
  report.id = 'error-feedback'
  document.querySelector('#reload-game')!.before(report)
  button.innerHTML = `
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path fill="#9e4f37" d="M1 4h18v11H9v2H7v2H4v-4H1z"/>
      <path fill="#e69c48" d="M1 3h18v11H8v2H6v1H4v-3H1z"/>
      <path fill="#ffefb6" d="M2 2h16v1h1v9h-1v1H8v1H6v1H4v-2H2v-1H1V3h1z"/>
      <path fill="#553b40" d="M5 7h2v2H5zm4 0h2v2H9zm4 0h2v2h-2z"/>
    </svg>
    <span>${text.label}</span>`
  button.dataset.tooltip = button.ariaLabel = text.title
  report.textContent = text.title
  const dialog = document.createElement('dialog')
  dialog.id = 'feedback-dialog'
  dialog.className = 'panel'
  dialog.setAttribute('aria-labelledby', 'feedback-title')
  dialog.innerHTML = `
    <h2 id="feedback-title" tabindex="-1" autofocus>${text.title}</h2>
    <form autocomplete="off">
      <fieldset aria-label="${text.category}">
        ${Object.entries(text.categories).map(([key, label]) => `
          <label><input type="radio" name="category" value="${key}">${label}</label>`).join('')}
      </fieldset>
      <label>${text.message}
        <textarea id="feedback-message" required maxlength="2000" rows="4" placeholder="${text.prompt}"></textarea>
      </label>
      ${allowReply ? `<label>${text.email}
        <input id="feedback-email" type="email" maxlength="254">
      </label>` : ''}
      <div class="feedback-attachment">
        <img alt="${text.preview}" hidden>
        <button type="button" class="panel" id="feedback-attach">${text.attach}</button>
      </div>
      <p>${allowReply ? text.privacy : text.privacyWithoutReply}</p>
      <div role="status" id="feedback-status"></div>
      <div class="feedback-actions">
        <button type="button" class="panel" id="feedback-cancel">${text.cancel}</button>
        <button class="panel" id="feedback-send">${text.send}</button>
      </div>
    </form>
    <div id="feedback-sent" hidden>
      <p>${text.sent}</p>
      <button class="panel" id="feedback-close">${text.close}</button>
    </div>`
  const form = dialog.querySelector('form')!
  const message = form.querySelector('textarea')!
  const invalid = allowReply ? text.invalid : text.invalidMessage
  const attach = form.querySelector<HTMLButtonElement>('#feedback-attach')!
  const preview = form.querySelector('img')!
  const status = form.querySelector<HTMLElement>('[role=status]')!
  const send = form.querySelector<HTMLButtonElement>('#feedback-send')!
  const sent = dialog.querySelector<HTMLElement>('#feedback-sent')!
  const close = dialog.querySelector<HTMLButtonElement>('#feedback-close')!
  const cancel = form.querySelector<HTMLButtonElement>('#feedback-cancel')!
  function picture(data: string) {
    if (data) preview.src = data
    else preview.removeAttribute('src')
    preview.hidden = !data
    attach.textContent = data ? text.remove : text.attach
  }
  attach.onclick = () => {
    status.textContent = ''
    if (!preview.hidden) return picture('')
    attach.disabled = send.disabled = true
    requestAnimationFrame(() => {
      try {
        if (dialog.open) picture(screenshot())
      } catch (error) {
        console.warn('Cannot take game screenshot.', { error })
        status.textContent = text.unavailable
      } finally {
        attach.disabled = send.disabled = false
      }
    })
  }
  message.oninput = () => message.setCustomValidity(message.value.trim() ? '' : text.empty)
  form.onsubmit = async event => {
    event.preventDefault()
    if (send.disabled) return
    const body = JSON.stringify({
      category: new FormData(form).get('category'), message: message.value.trim(),
      ...(allowReply ? { email: form.querySelector<HTMLInputElement>('#feedback-email')!.value.trim() } : {}),
      screenshot: preview.getAttribute('src') ?? '', build: import.meta.env.VITE_SWARM_VERSION, device: device(),
    })
    const fields = form.querySelectorAll<HTMLElement>('fieldset, label, .feedback-attachment, .feedback-actions')
    for (const field of fields) field.inert = true
    send.disabled = true
    status.textContent = text.sending
    try {
      const result = await fetch(import.meta.env.VITE_SWARM_FEEDBACK_URL, {
        method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'strict-origin',
        headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(15000),
      })
      if (result.status !== 204) {
        console.warn('Feedback rejected.', { status: result.status })
        status.textContent = result.status === 429 ? text.busy : result.status === 400 ? invalid : text.failed
        return
      }
      form.hidden = true
      sent.hidden = false
      close.focus()
    } catch (error) {
      console.warn('Cannot send feedback.', { error })
      status.textContent = text.failed
    } finally {
      send.disabled = false
      for (const field of fields) field.inert = false
    }
  }
  dialog.onkeydown = event => event.stopPropagation()
  dialog.oncancel = event => { if (send.disabled) event.preventDefault() }
  cancel.onclick = close.onclick = () => dialog.close()
  dialog.onclose = () => {
    picture('')
    form.reset()
    message.setCustomValidity('')
    status.textContent = ''
    form.hidden = false
    sent.hidden = true
  }
  document.body.append(dialog)
  for (const trigger of [button, report]) {
    trigger.setAttribute('aria-controls', dialog.id)
    trigger.ariaHasPopup = 'dialog'
    trigger.onclick = () => {
      const category = trigger === report ? 'bug' : 'other'
      form.querySelector<HTMLInputElement>(`[value="${category}"]`)!.checked = true
      attach.disabled = !performance.getEntriesByName('battle-drawn').length
      dialog.showModal()
    }
    trigger.type = 'button'
    trigger.className = 'panel'
  }
  return dialog
}

const dialog = bindFeedback()
new MutationObserver(() => window.dispatchEvent(new Event('feedback-toggle')))
  .observe(dialog, { attributeFilter: ['open'] })
