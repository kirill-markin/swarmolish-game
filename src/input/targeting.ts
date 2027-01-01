type TargetInput = {
  start?: (e: PointerEvent) => void
  hover?: (e: PointerEvent) => void
  choose: (e: PointerEvent) => void
  reset?: () => void
  confirm?: (e: KeyboardEvent) => void
  dismiss: () => void
}

export function bindTarget(layer: HTMLElement, controls: HTMLElement, cancel: HTMLButtonElement, input: TargetInput) {
  let pointer: number | undefined
  const events = new AbortController()
  const observer = new MutationObserver(() => {
    if (document.querySelector('dialog[open]')) close()
  })

  function close() {
    if (events.signal.aborted) return
    cancelPress()
    events.abort()
    observer.disconnect()
    layer.remove()
    controls.remove()
    input.dismiss()
  }
  function cancelPress() {
    pointer = undefined
  }
  function reset() {
    cancelPress()
    input.reset?.()
  }
  layer.id = 'spell-target'
  controls.id = 'spell-aim'
  layer.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary || e.ctrlKey) return
    pointer = e.pointerId
    layer.setPointerCapture(pointer)
    input.start?.(e)
  }
  layer.onpointerenter = layer.onpointermove = e => {
    if (e.isPrimary && (pointer === undefined || pointer === e.pointerId)) input.hover?.(e)
  }
  layer.onpointerup = e => {
    if (pointer !== e.pointerId) return
    pointer = undefined
    if (e.clientX < 0 || e.clientY < 0 || e.clientX >= innerWidth || e.clientY >= innerHeight) return reset()
    input.choose(e)
  }
  layer.onpointercancel = layer.onlostpointercapture = e => {
    if (e.pointerId === pointer) reset()
  }
  layer.oncontextmenu = e => {
    e.preventDefault()
    close()
  }
  cancel.onclick = close
  window.addEventListener('keydown', e => {
    if (e.code !== 'Escape' && e.code !== 'Enter') return
    if (e.code === 'Enter' && !input.confirm && e.target !== cancel) return
    e.preventDefault()
    e.stopPropagation()
    if (e.repeat) return
    if (e.code === 'Escape' || e.target === cancel) close()
    else input.confirm?.(e)
  }, { capture: true, signal: events.signal })
  document.querySelector('#atlas')!.append(layer)
  document.body.append(controls)
  observer.observe(document.body, { subtree: true, attributeFilter: ['open'] })
  return { close, cancelPress, signal: events.signal }
}
