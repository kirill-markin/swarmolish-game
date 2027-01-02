import './tooltips.css'
import { formatShortcut } from '../locale/en/format.ts'

type Trigger = HTMLElement | SVGElement

export function bindTooltips() {
  const panel = document.createElement('div')
  panel.id = 'tooltip'
  panel.className = 'panel'
  panel.setAttribute('role', 'tooltip')
  const heading = document.createElement('div')
  const title = document.createElement('b')
  const key = document.createElement('kbd')
  const details = document.createElement('div')
  const hint = document.createElement('div')
  heading.append(title, key)
  panel.append(heading, details, hint)

  let active: Trigger | undefined
  let keyboard = false
  const changes = new MutationObserver(render)
  const movement = new MutationObserver(position)
  const size = new ResizeObserver(position)

  function hide() {
    if (!active) return
    changes.disconnect()
    movement.disconnect()
    size.disconnect()
    panel.remove()
    active = undefined
  }

  function position() {
    if (!active) return
    const box = active.getBoundingClientRect()
    if (!box.width || !box.height || box.bottom <= 0 || box.top >= innerHeight || box.right <= 0 || box.left >= innerWidth) return hide()
    panel.style.maxWidth = ''
    const width = panel.offsetWidth
    const height = panel.offsetHeight
    const gap = 10
    let x = box.left + (box.width - width) / 2
    let y = box.top - height - gap
    if (y < gap) {
      y = box.bottom + gap
      if (y + height > innerHeight - gap) {
        const right = innerWidth - box.right
        const room = Math.max(box.left, right) - 2 * gap
        if (room >= 150 && room < width) panel.style.maxWidth = room + 'px'
        x = right > box.left ? box.right + gap : box.left - panel.offsetWidth - gap
        y = box.top + (box.height - panel.offsetHeight) / 2
      }
    }
    panel.style.left = Math.round(Math.max(gap, Math.min(x, innerWidth - panel.offsetWidth - gap))) + 'px'
    panel.style.top = Math.round(Math.max(gap, Math.min(y, innerHeight - panel.offsetHeight - gap))) + 'px'
  }

  function render() {
    if (!active) return
    const label = active.dataset.tooltip
    if (!label || active.matches('.inspecting')) return hide()
    title.textContent = label
    key.textContent = active.matches('.node') ? null : formatShortcut(active.ariaKeyShortcuts)
    const description = active.ariaDescription
    const [effect, note] = description && description !== label ? description.split('\n') : []
    details.textContent = effect ?? ''
    hint.textContent = note ?? ''
    position()
  }

  function show(target: EventTarget | null) {
    const next = target instanceof Element ? target.closest<Trigger>('[data-tooltip]') : null
    if (next === active) return
    hide()
    if (!next) return
    active = next
    const host = next.closest('dialog') ?? document.body
    host.append(panel)
    changes.observe(next, { attributeFilter: ['data-tooltip', 'aria-description', 'aria-keyshortcuts'] })
    movement.observe(next, { attributeFilter: ['style', 'transform'] })
    size.observe(next)
    size.observe(panel)
    render()
  }

  document.addEventListener('pointerover', event => {
    if (event.pointerType !== 'mouse' || event.buttons) return
    const target = event.target
    if (target instanceof Element && target.closest('.handbook-fact') && !target.closest('svg')) return hide()
    show(target)
  })
  document.addEventListener('pointerout', event => {
    if (active && !(event.relatedTarget instanceof Node && active.contains(event.relatedTarget))) hide()
  })
  document.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('.handbook-card [data-tooltip]')) show(event.target)
  })
  document.addEventListener('focusin', event => {
    if (keyboard && event.target instanceof Element && event.target.matches(':focus-visible')) show(event.target)
  })
  document.addEventListener('focusout', hide)
  document.addEventListener('pointerdown', () => {
    keyboard = false
    hide()
  }, true)
  document.addEventListener('keydown', event => {
    keyboard = true
    if (event.key === 'Escape') hide()
  }, true)
  document.addEventListener('close', hide, true)
  document.addEventListener('scroll', position, true)
  document.addEventListener('upgrade-view', position)
  window.addEventListener('resize', position)
  window.addEventListener('blur', hide)
  if (matchMedia('(hover: hover)').matches) show(document.querySelector('[data-tooltip]:hover'))
}
