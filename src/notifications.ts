export function bindNotifications(panel: HTMLElement) {
  const text = panel.querySelector('[role="status"]')!
  const messages: string[] = []
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let animation: Animation | undefined

  function showNext() {
    const message = messages[0]
    panel.hidden = message === undefined
    text.textContent = message ?? ''
    if (message === undefined) return

    const slide = reduced.matches ? 0 : 170
    const duration = 2500 + 2 * slide
    const above = 'translateY(calc(-100% - var(--notice-top) - 10px))'
    animation = panel.animate(slide ? [
      { transform: above, easing: 'ease-out' },
      { transform: 'none', offset: slide / duration },
      { transform: 'none', offset: 1 - slide / duration, easing: 'ease-in' },
      { transform: above },
    ] : [], duration)
    animation.onfinish = dismiss
  }

  function dismiss() {
    if (animation) {
      animation.onfinish = null
      if (animation.playState !== 'finished') animation.finish()
      animation = undefined
    }
    messages.shift()
    showNext()
  }

  panel.querySelector('button')!.onclick = dismiss
  panel.oncontextmenu = event => {
    event.preventDefault()
    dismiss()
  }

  return {
    add(message: string, dialog?: HTMLDialogElement) {
      if (messages.includes(message)) return
      messages.push(message)
      dialog?.addEventListener('close', () => {
        const index = messages.indexOf(message)
        if (!index) dismiss()
        else if (index > 0) messages.splice(index, 1)
      }, { once: true })
      if (messages.length === 1) showNext()
    },
  }
}

export function bindSaveIndicator(quill: HTMLElement) {
  const minimum = 1500
  const fadeDuration = 300
  let started = 0
  let fade: Animation | undefined

  function hide() {
    quill.hidden = true
    fade = undefined
  }

  return {
    start() {
      started = performance.now()
      if (fade) {
        fade.onfinish = null
        fade.cancel()
        fade = undefined
      }
      if (!quill.hidden) return
      quill.hidden = false
      quill.animate([{ opacity: 0 }, { opacity: 1 }], 180)
    },
    finish() {
      const delay = Math.max(0, minimum - fadeDuration - (performance.now() - started))
      fade = quill.animate([{ opacity: 1 }, { opacity: 0 }], { delay, duration: fadeDuration })
      fade.onfinish = hide
    },
    fail: hide,
  }
}
