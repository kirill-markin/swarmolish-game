import { isLegendary, spellStats } from '../content/spells.ts'
import type { Spell } from '../progression.ts'
import { magicRange } from '../wizard.ts'
import { projection } from '../world-core.ts'
import type { Point } from '../world.ts'
import type { AtlasView } from './atlas.ts'
import type { Army } from './hotbar-layout.ts'
import { spellEnd, spellInReach, spellPoint } from './spell-geometry.ts'
import { spellDetails } from './spells.ts'

type Aim = {
  spell: Spell
  army: Army
  view: () => AtlasView
  wizard: () => Point
  requiresPlay: () => boolean
  commit: (start: Point, end: Point | undefined, radius: number) => boolean
  focus: (range: number) => void
  dismiss: (cast: boolean) => void
}

export function aimSpell({ spell, army, view, wizard, requiresPlay, commit, focus, dismiss }: Aim) {
  const legendary = isLegendary(spell)
  const { radius, distance } = spellStats(spell, army.upgrades)
  const range = magicRange(army.abilities) * (legendary ? 8 : 1)
  const directional = spell === 'iceWall' || spell === 'tornado'
  const layer = document.createElement('div')
  layer.id = 'spell-target'
  const controls = document.createElement('div')
  controls.id = 'spell-aim'
  controls.className = 'panel'
  controls.classList.toggle('legendary', legendary)
  const field = document.querySelector<HTMLElement>('#atlas')!
  const { name, icon } = spellDetails(spell, army.upgrades)
  controls.innerHTML = `${icon}<div><b>${name}</b><span role="status"></span></div>
    <button class="panel" type="button" aria-keyshortcuts="Enter">Cast</button>
    <button class="panel" type="button" aria-label="Cancel spell" aria-keyshortcuts="Escape">×</button>`
  const [confirm, cancel] = controls.querySelectorAll('button')
  const hint = controls.querySelector('span')!
  layer.innerHTML = `<svg aria-hidden="true">
    <ellipse stroke="#ffdb7d" stroke-dasharray="10 6" fill="none"/>
    <g stroke="currentColor">
      <rect x="${-radius}" y="${-radius}" height="${2 * radius}" rx="${radius}" fill="currentColor" fill-opacity=".27" vector-effect="non-scaling-stroke"/>
      <path d="M-6 0H6M0 -6V6M0 0" fill="none" stroke-width="2"/>
    </g>
  </svg>`
  const ring = layer.querySelector('ellipse')!
  const marker = layer.querySelector('g')!
  const footprint = layer.querySelector('rect')!
  const cross = layer.querySelector('path')!
  confirm.hidden = !legendary
  field.append(layer)
  document.body.append(controls)
  const target = (screen: Point) => spellPoint(screen, view(), innerWidth, innerHeight)
  let pointer: number | undefined
  let hover: Point | undefined
  let anchor: Point | undefined
  let fixed: Point | undefined
  let preview: Point | undefined
  let end: Point | undefined
  let previousHint: string | undefined
  let showPauseHint = false
  let closed = false

  function pauseChanged() {
    pointer = undefined
    showPauseHint = false
    controls.classList.toggle('needs-play', requiresPlay())
    paint()
  }

  function paint() {
    if (closed) return
    const camera = view()
    const { zoom } = camera
    const center = wizard()
    const point = fixed ?? (hover && target(hover))
    preview = anchor ?? point
    end = directional && anchor && point ? spellEnd(anchor, point, distance, spell) : undefined
    const valid = preview && spellInReach(center, range, preview, end)
    const description = showPauseHint ? 'Press Play to use magic.'
      : preview && !valid ? 'Out of range · Move closer'
      : legendary ? fixed ? 'Permanent impact · Allies at risk' : 'Choose impact site'
      : directional ? anchor ? 'Choose the end point' : 'Drag a line or tap twice'
      : 'Choose a target'
    if (description !== previousHint) {
      previousHint = description
      hint.textContent = description
    }
    confirm.disabled = !fixed || !valid
    const screenX = (p: Point) => innerWidth / 2 + (p.x - camera.x) * zoom
    const screenY = (p: Point) => innerHeight / 2 + (p.y * projection - camera.y) * zoom
    if (legendary) {
      ring.setAttribute('cx', String(screenX(center)))
      ring.setAttribute('cy', String(screenY(center)))
      ring.setAttribute('rx', String(range * zoom))
      ring.setAttribute('ry', String(range * zoom * projection))
    }
    marker.style.display = preview ? '' : 'none'
    if (!preview) return
    const dx = end ? end.x - preview.x : 0
    const dy = end ? end.y - preview.y : 0
    marker.style.color = !valid ? '#ff5555' : legendary ? '#ffae55' : '#89fbff'
    marker.setAttribute('transform', `translate(${screenX(preview)} ${screenY(preview)})`)
    footprint.setAttribute('width', String(2 * radius + Math.hypot(dx, dy)))
    footprint.setAttribute('transform', `scale(${zoom} ${zoom * projection}) rotate(${Math.atan2(dy, dx) * 180 / Math.PI})`)
    if (directional) cross.setAttribute('d', `M-6 0H6M0 -6V6M0 0L${dx * zoom} ${dy * zoom * projection}`)
  }

  function close(cast = false) {
    if (closed) return
    closed = true
    layer.remove()
    controls.remove()
    window.removeEventListener('keydown', key, true)
    observer.disconnect()
    dismiss(cast)
  }
  function cast() {
    paint()
    if (!preview || !spellInReach(wizard(), range, preview, end)) return
    if (legendary && !fixed) return
    if (directional && !end) return
    if (requiresPlay()) {
      showPauseHint = true
      paint()
      return
    }
    if (commit(preview, end, radius)) close(true)
  }
  function key(e: KeyboardEvent) {
    if (e.code !== 'Escape' && e.code !== 'Enter') return
    e.preventDefault()
    e.stopPropagation()
    if (e.repeat) return
    if (e.code === 'Escape' || e.target === cancel) close()
    else if (legendary && !fixed && hover) {
      fixed = target(hover)
      paint()
    } else cast()
  }
  const screen = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY })
  layer.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary || e.ctrlKey) return
    pointer = e.pointerId
    layer.setPointerCapture(pointer)
    fixed = undefined
    hover = screen(e)
    if (directional && !anchor) {
      const start = target(hover)
      if (spellInReach(wizard(), range, start)) anchor = start
    }
    paint()
  }
  layer.onpointerenter = layer.onpointermove = e => {
    if (fixed || !e.isPrimary || (pointer !== undefined && pointer !== e.pointerId)) return
    hover = screen(e)
    paint()
  }
  layer.onpointerup = e => {
    if (pointer !== e.pointerId) return
    pointer = undefined
    if (e.clientX < 0 || e.clientY < 0 || e.clientX >= innerWidth || e.clientY >= innerHeight) return reset()
    hover = screen(e)
    if (legendary) {
      fixed = target(hover)
      paint()
    } else cast()
  }
  function reset() {
    pointer = undefined
    anchor = hover = undefined
    paint()
  }
  layer.onpointercancel = layer.onlostpointercapture = e => {
    if (e.pointerId === pointer) reset()
  }
  layer.oncontextmenu = e => {
    e.preventDefault()
    close()
  }
  cancel.onclick = () => close()
  confirm.onclick = cast
  const observer = new MutationObserver(() => {
    if (document.querySelector('dialog[open]')) close()
  })
  observer.observe(document.body, { subtree: true, attributeFilter: ['open'] })
  window.addEventListener('keydown', key, true)
  if (legendary) focus(range)
  pauseChanged()
  return { close, paint, pauseChanged, legendary, spell }
}
