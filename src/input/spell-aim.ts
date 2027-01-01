import {
  cancelSpell, castSpell, chooseEnd, chooseSite, chooseTarget, drawDirection, outOfRange, permanentImpact,
  lakeImpact, ringImpact, singleMode, volleyMode, volleyTarget,
} from '../locale/en/skills.ts'
import { isLegendary, spellStats } from '../content/spells.ts'
import { track } from '../analytics.ts'
import { rank } from '../content/training.ts'
import { troopImpact, type Scar } from '../generation/scars.ts'
import type { Kingdom } from '../generation/campaign.ts'
import { meteorShower } from '../meteor-shower.ts'
import { countAction } from '../play-metrics.ts'
import type { Spell } from '../progression.ts'
import { magicRange } from '../wizard.ts'
import { projection } from '../world-core.ts'
import type { Point } from '../world.ts'
import type { AtlasView } from './atlas.ts'
import type { Army } from './hotbar-layout.ts'
import { lakeShore, spellEnd, spellInReach, spellPoint } from './spell-geometry.ts'
import { spellDetails } from './spells.ts'

type Aim = {
  spell: Spell
  army: Army
  view: () => AtlasView
  wizard: () => Point
  presence: () => import('../town-presence.ts').Presence | undefined
  terrain: () => Kingdom | undefined
  commit: (start: Point, end: Point | undefined, impacts: readonly Scar[]) => boolean
  focus: (range: number) => void
  dismiss: (cast: boolean) => void
}

export function aimSpell({ spell, army, view, wizard, presence, terrain, commit, focus, dismiss }: Aim) {
  const legendary = isLegendary(spell)
  const { radius, distance } = spellStats(spell, army.upgrades)
  const split = spell === 'armageddon' && rank(army.upgrades, 'armageddon.volley') > 0
  const outerRing = spell === 'blackHole' && rank(army.upgrades, 'blackHole.ring') > 0
  const chosen: Point[] = []
  let volley = false
  const impactRadius = () => volley ? 270 : radius
  function impactAt(point: Point): Scar {
    if (!isLegendary(spell)) throw new RangeError('Expected a legendary spell')
    return { ...point, spell, radius: impactRadius(), reserveGrowth: 2, ...(outerRing && { ring: true }) }
  }
  const range = magicRange(army.abilities) * (legendary ? 8 : 1)
  const fromKingdom = (point: Point) => !!presence()?.casts(point, legendary)
  const reaches = (start: Point, end?: Point) => spellInReach(wizard(), range, start, end, fromKingdom)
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
    <button class="panel volley" type="button" aria-pressed="false" aria-label="${volleyMode}" data-tooltip="${volleyMode}">3×</button>
    <button class="panel cast" type="button" aria-keyshortcuts="Enter">${castSpell}</button>
    <button class="panel" type="button" aria-label="${cancelSpell}" aria-keyshortcuts="Escape">×</button>`
  const [mode, confirm, cancel] = controls.querySelectorAll('button')
  mode.hidden = !split
  mode.onclick = () => {
    volley = !volley
    mode.ariaPressed = String(volley)
    mode.dataset.tooltip = mode.ariaLabel = volley ? singleMode : volleyMode
    track('armageddon_mode_changed', { impacts: volley ? 3 : 1 })
    chosen.length = 0
    fixed = undefined
    reset()
  }
  const hint = controls.querySelector('span')!
  const meteors = spell === 'armageddon' ? meteorShower({ x: 0, y: 0 }, 1).map(({ x, y, radius }) =>
    `<circle cx="${x}" cy="${y}" r="${radius}" vector-effect="non-scaling-stroke"/>`).join('') : ''
  layer.innerHTML = `<svg aria-hidden="true">
    <ellipse stroke="#ffdb7d" stroke-dasharray="10 6" fill="none"/>
    <g class="towns" stroke="var(--ui-action)" stroke-dasharray="6 4" fill="none"/>
    ${meteors ? `<defs><g id="meteor-shower">${meteors}</g></defs>
    <g class="landings" stroke="#ffae55" fill="#ffae55" fill-opacity=".27">
      <use href="#meteor-shower"/><use href="#meteor-shower"/>
    </g>` : ''}
    <g class="marker" stroke="currentColor">
      <g class="boundary"></g>
      <rect x="${-radius}" y="${-radius}" height="${2 * radius}" rx="${radius}" fill="currentColor" fill-opacity=".27" vector-effect="non-scaling-stroke"/>
      <path d="M-6 0H6M0 -6V6M0 0" fill="none" stroke-width="2"/>
    </g>
  </svg>`
  const ring = layer.querySelector('ellipse')!
  const towns = layer.querySelector<SVGGElement>('.towns')!
  const influence = presence()?.field
  const townRange = influence && (influence.empire || !legendary && influence.towers)
  if (townRange) {
    towns.innerHTML = influence.centers.map(({ x, y, radius }) =>
      `<circle cx="${x}" cy="${y}" r="${radius}" vector-effect="non-scaling-stroke"/>`).join('')
  }
  const marker = layer.querySelector<SVGGElement>('.marker')!
  const landings = layer.querySelectorAll<SVGUseElement>('.landings use')
  const boundary = layer.querySelector<SVGGElement>('.boundary')!
  if (meteors) boundary.innerHTML = '<use href="#meteor-shower" fill="currentColor" fill-opacity=".27"/>'
  if (outerRing) {
    const area = troopImpact(impactAt(wizard()))
    boundary.innerHTML = `<circle r="${area.radius}" fill="#b189ff" fill-opacity=".25" stroke="#c7acff" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/>`
  }
  const footprint = layer.querySelector('rect')!
  if (meteors) footprint.remove()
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
  let shore: Point | undefined
  let flooded = 0
  let closed = false

  function cancelPress() {
    pointer = undefined
  }

  function showLake(world: Kingdom | undefined) {
    if (world && fixed && fixed !== shore) {
      shore = fixed
      const { count, islands } = lakeShore(world, impactAt(fixed))
      flooded = count
      const circles = islands.map(({ x, y, radius }) => `<circle cx="${x}" cy="${y}" r="${radius}" vector-effect="non-scaling-stroke"/>`).join('')
      boundary.innerHTML = `<defs>
        <mask id="lake-water" maskUnits="userSpaceOnUse" x="${-radius}" y="${-radius}" width="${2 * radius}" height="${2 * radius}">
          <circle r="${radius}" fill="white" stroke="none"/>
          <g fill="black" stroke="none">${circles}</g>
        </mask>
        <clipPath id="lake-basin"><circle r="${radius}"/></clipPath>
        </defs>
        <circle r="${radius}" mask="url(#lake-water)" fill="#70cfff" fill-opacity=".58" stroke="none"/>
        <g clip-path="url(#lake-basin)" stroke="#bcefff" fill="none">${circles}</g>`
    }
    if (!world && shore) {
      shore = undefined
      boundary.replaceChildren()
    }
  }

  function paint() {
    if (closed) return
    const camera = view()
    const { zoom } = camera
    const center = wizard()
    const point = fixed ?? (hover && target(hover))
    preview = anchor ?? point
    end = directional && anchor && point ? spellEnd(anchor, point, distance, spell) : undefined
    const valid = preview && reaches(preview, end) && chosen.every(p => reaches(p))
    const world = spell === 'moonfall' && fixed ? terrain() : undefined
    if (spell === 'moonfall') showLake(world)
    const description = preview && !valid ? outOfRange
      : world ? lakeImpact(flooded)
      : fixed ? outerRing ? ringImpact : permanentImpact
      : volley ? volleyTarget(chosen.length + 1)
      : legendary ? chooseSite
      : directional ? anchor ? chooseEnd : drawDirection
      : chooseTarget
    if (description !== previousHint) {
      previousHint = description
      hint.textContent = description
    }
    confirm.disabled = !fixed || !valid || spell === 'moonfall' && !world
    const screenX = (p: Point) => innerWidth / 2 + (p.x - camera.x) * zoom
    const screenY = (p: Point) => innerHeight / 2 + (p.y * projection - camera.y) * zoom
    const scale = zoom * (meteors ? impactRadius() : 1)
    const ground = `scale(${scale} ${scale * projection})`
    if (townRange) towns.setAttribute('transform', `translate(${innerWidth / 2 - camera.x * zoom} ${innerHeight / 2 - camera.y * zoom}) scale(${zoom} ${zoom * projection})`)
    ring.setAttribute('cx', String(screenX(center)))
    ring.setAttribute('cy', String(screenY(center)))
    ring.setAttribute('rx', String(range * zoom))
    ring.setAttribute('ry', String(range * zoom * projection))
    if (legendary) {
      landings.forEach((landing, i) => {
        const point = chosen[i]
        landing.style.display = point ? '' : 'none'
        if (point) landing.setAttribute('transform', `translate(${screenX(point)} ${screenY(point)}) ${ground}`)
      })
    }
    marker.style.display = preview ? '' : 'none'
    if (!preview) return
    const dx = end ? end.x - preview.x : 0
    const dy = end ? end.y - preview.y : 0
    marker.style.color = !valid ? '#ff5555' : legendary ? '#ffae55' : 'var(--ui-action)'
    marker.setAttribute('transform', `translate(${screenX(preview)} ${screenY(preview)})`)
    if (legendary) {
      boundary.setAttribute('transform', ground)
      if (meteors) return
      footprint.setAttribute('fill', world ? 'none' : 'currentColor')
    }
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
  function chooseLanding(screen: Point) {
    const point = target(screen)
    if (!reaches(point)) countAction('spell:range', 1)
    else if (volley && chosen.length < 2) {
      chosen.push(point)
      hover = undefined
    } else fixed = point
    paint()
  }
  function cast() {
    paint()
    if (!preview) return
    if (!reaches(preview, end)) return countAction('spell:range', 1)
    if (legendary && confirm.disabled) return
    if (directional && !end) return
    if (commit(preview, end, legendary ? [...chosen, preview].map(impactAt) : [])) close(true)
  }
  function key(e: KeyboardEvent) {
    if (e.code !== 'Escape' && e.code !== 'Enter') return
    e.preventDefault()
    e.stopPropagation()
    if (e.repeat) return
    if (e.code === 'Escape' || e.target === cancel) close()
    else if (e.target === mode) mode.click()
    else if (legendary && !fixed && hover) chooseLanding(hover)
    else cast()
  }
  const screen = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY })
  layer.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary || e.ctrlKey) return
    pointer = e.pointerId
    layer.setPointerCapture(pointer)
    // A second finger can still turn this press into a pinch. Keep confirmed targets in world coordinates.
    hover = screen(e)
    if (directional && !anchor) {
      const start = target(hover)
      if (reaches(start)) anchor = start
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
      if (fixed) chosen.length = 0
      fixed = undefined
      chooseLanding(hover)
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
  paint()
  return { close, paint, cancelPress, legendary, spell }
}
