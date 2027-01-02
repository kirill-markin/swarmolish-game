import * as text from '../locale/en/upgrades.ts'
import { infoButton } from './info-button.ts'

export type Entry = {
  button: HTMLButtonElement
  name: string
  effect: string
  status: string
  state?: 'selected' | 'learned' | 'available' | 'locked'
  parent?: string
  learned: boolean
  details: () => void
  togglePin?: () => void
}

export function bindUpgradeCallout(viewport: HTMLElement, tree: HTMLElement) {
  const panel = document.createElement('section')
  panel.className = 'upgrade-callout'
  panel.ariaLive = 'polite'
  panel.hidden = true
  viewport.after(panel)
  let current: Entry | undefined
  let path: Element[] = []

  function dismiss() {
    current = undefined
    panel.hidden = true
    for (const element of path) element.classList.remove('required', 'inspecting')
    path = []
  }

  function position() {
    if (!current) return
    const box = current.button.getBoundingClientRect()
    const frame = viewport.getBoundingClientRect()
    const x = box.left + box.width / 2 - frame.left
    const y = box.top + box.height / 2 - frame.top
    panel.hidden = x < 0 || x > frame.width || y < 0 || y > frame.height
    if (panel.hidden) return
    const gap = Math.max(box.width / 2 + 10, 15)
    const w = panel.offsetWidth
    const right = x + gap + w + 8 < frame.width
    const side = right || x > w + gap + 8
    const above = y > frame.height / 2
    const inset = Math.min(8, frame.height / 20)
    const room = side ? frame.height : Math.max(y, frame.height - y) - gap
    panel.style.maxHeight = Math.max(50, room - inset * 2) + 'px'
    const h = panel.offsetHeight
    const left = side ? right ? x + gap : x - gap - w : Math.max(inset, Math.min(x - w / 2, frame.width - w - inset))
    const top = side ? Math.max(inset, Math.min(y - h / 2, frame.height - h - inset)) : above ? y - gap - h : y + gap
    panel.style.left = left + 'px'
    panel.style.top = top + 'px'
    panel.style.transformOrigin = `${x - left}px ${y - top}px`
  }

  function show(entry: Entry, entries: ReadonlyMap<string, Entry>, jump: (target: Entry) => void) {
    dismiss()
    current = entry
    const missing: Entry[] = []
    let item: Entry | undefined = entry
    let needsParent = !entry.learned
    while (item) {
      const edge = tree.querySelector(`[data-to="${item.button.dataset.node}"]`)
      if (edge) path.push(edge)
      path.push(item.button)
      item = item.parent ? entries.get(item.parent) : undefined
      if (item?.learned) needsParent = false
      if (item && needsParent) missing.unshift(item)
    }
    for (const element of path) element.classList.add('required')
    entry.button.classList.add('inspecting')
    const heading = document.createElement('div')
    const name = document.createElement('strong')
    name.textContent = entry.name
    const close = document.createElement('button')
    close.type = 'button'
    close.ariaLabel = text.dismiss
    close.textContent = '×'
    close.onclick = dismiss
    heading.append(name)
    const { togglePin } = entry
    if (togglePin && entry.state !== 'learned') {
      const pin = document.createElement('button')
      pin.type = 'button'
      pin.className = 'upgrade-pin'
      pin.innerHTML = '<svg viewBox="-2 -2 24 24" aria-hidden="true"><use href="#quest-star"/></svg>'
      const update = () => {
        const pinned = entry.button.hasAttribute('data-pinned')
        pin.ariaPressed = String(pinned)
        pin.ariaLabel = pin.dataset.tooltip = (pinned ? text.unpinUpgrade : text.pinUpgrade)(entry.name)
      }
      pin.onclick = () => {
        togglePin()
        update()
      }
      update()
      heading.append(pin)
    }
    heading.append(infoButton(entry.name, entry.details), close)
    const status = document.createElement('b')
    if (entry.state) status.dataset.state = entry.state
    status.textContent = entry.status
    const effect = document.createElement('div')
    effect.textContent = entry.effect
    panel.replaceChildren(heading, status, effect)
    if (missing.length) {
      const previous = document.createElement('button')
      previous.className = 'missing'
      previous.textContent = text.requires(missing.map(value => value.name))
      previous.onclick = () => jump(missing[0])
      panel.append(previous)
    }
    panel.scrollTop = 0
    position()
  }

  const dialog = viewport.closest('dialog')!
  dialog.addEventListener('cancel', event => {
    if (!current || panel.closest('[hidden]')) return
    event.preventDefault()
    dismiss()
  })
  dialog.addEventListener('close', () => {
    dismiss()
    panel.replaceChildren()
  })
  viewport.addEventListener('click', event => {
    if (!(event.target as Element).closest('button')) dismiss()
  })
  return { show, dismiss, position }
}
