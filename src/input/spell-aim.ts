import {
  cancelSpell, castSpell, chooseEnd, chooseSite, chooseTarget, drawDirection, outOfRange, permanentImpact,
  lakeImpact, surveyingImpact, impactReward, ringImpact, singleMode, volleyMode, volleyTarget,
} from '../locale/en/skills.ts'
import { isLegendary, spellStats } from '../content/spells.ts'
import { prepareSpell } from '../rendering/spell-focus.ts'
import { track } from '../analytics.ts'
import { rank } from '../content/training.ts'
import { troopImpact, type Scar } from '../generation/scars.ts'
import type { Kingdom, Location } from '../generation/campaign.ts'
import type { Town } from '../kingdom-army.ts'
import { impactPoints, surveyStrike, type LegendaryImpact } from '../legendary-impact.ts'
import { countAction } from '../play-metrics.ts'
import type { Spell } from '../progression.ts'
import { magicRange } from '../wizard.ts'
import { projection } from '../world-core.ts'
import type { Point } from '../world.ts'
import type { AtlasView } from './atlas.ts'
import type { Army } from './hotbar-layout.ts'
import { impactPath, spellEnd, spellInReach, spellPoint } from './spell-geometry.ts'
import { bindTarget } from './targeting.ts'
import { spellDetails } from './spells.ts'

type Aim = {
  spell: Spell
  army: Army
  view: () => AtlasView
  wizard: () => Point
  presence: () => import('../town-presence.ts').Presence | undefined
  terrain: () => Kingdom | undefined
  owned: ReadonlyMap<number, Location>
  getTowns: () => readonly Town[]
  commit: (start: Point, end: Point | undefined, strike: LegendaryImpact | undefined) => boolean
  focus: (range: number) => void
  dismiss: (cast: boolean) => void
  report: (error: Error) => void
}

export function aimSpell({ spell, army, view, wizard, presence, terrain, owned, getTowns, commit, focus, dismiss, report }: Aim) {
  const legendary = isLegendary(spell)
  const { radius, distance } = spellStats(spell, army.upgrades)
  const split = spell === 'armageddon' && rank(army.upgrades, 'armageddon.volley') > 0
  const outerRing = spell === 'blackHole' && rank(army.upgrades, 'blackHole.ring') > 0
  const chosen: Point[] = []
  let volley = false
  const impactRadius = () => volley ? 270 : radius
  function impactAt(point: Point): Scar {
    if (!isLegendary(spell)) throw new RangeError('Expected a legendary spell')
    return { ...point, spell, radius: impactRadius(), destroyed: [], ...(outerRing && { ring: true }) }
  }
  const range = magicRange(army.abilities) * (legendary ? 8 : 1)
  const fromKingdom = (point: Point) => !!presence()?.casts(point, legendary)
  const reaches = (start: Point, end?: Point) => spellInReach(wizard(), range, start, end, fromKingdom)
  const directional = spell === 'iceWall' || spell === 'tornado'
  const layer = document.createElement('div')
  const controls = document.createElement('div')
  controls.className = 'panel'
  controls.classList.toggle('legendary', legendary)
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
    cancelPress()
    reset()
  }
  const hint = controls.querySelector('span')!
  const strikePath = '<path vector-effect="non-scaling-stroke" stroke-linejoin="round"/>'
  layer.innerHTML = `<svg aria-hidden="true">
    <ellipse stroke="#ffdb7d" stroke-dasharray="10 6" fill="none"/>
    <g class="towns" stroke="var(--ui-action)" stroke-dasharray="6 4" fill="none"/>
    ${split ? `<g class="landings" stroke="#ffae55" fill="#ffae55" fill-opacity=".27">${strikePath.repeat(2)}</g>` : ''}
    <g class="marker" stroke="currentColor">
      <g class="boundary" fill="currentColor" fill-opacity=".27">${legendary ? strikePath : ''}</g>
      <rect x="${-radius}" y="${-radius}" height="${2 * radius}" rx="${radius}" fill="currentColor" fill-opacity=".27" vector-effect="non-scaling-stroke"/>
      <path class="cross" d="M-6 0H6M0 -6V6M0 0" fill="none" stroke-width="2"/>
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
  const landings = layer.querySelectorAll<SVGPathElement>('.landings path')
  const boundary = layer.querySelector<SVGGElement>('.boundary')!
  const strike = boundary.querySelector('path')!
  if (outerRing) {
    const area = troopImpact(impactAt(wizard()))
    boundary.insertAdjacentHTML('afterbegin', `<circle r="${area.radius}" fill="#b189ff" fill-opacity=".25" stroke="#c7acff" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/>`)
  }
  const footprint = layer.querySelector('rect')!
  if (legendary) footprint.remove()
  const cross = layer.querySelector<SVGPathElement>('.cross')!
  confirm.hidden = !legendary
  const target = (screen: Point) => spellPoint(screen, view(), innerWidth, innerHeight)
  let hover: Point | undefined
  let anchor: Point | undefined
  let fixed: Point | undefined
  let preview: Point | undefined
  let end: Point | undefined
  let previousHint: string | undefined
  let survey: { point: Point, revision: number, result?: LegendaryImpact } | undefined
  let committed = false

  function surveyTarget(world: Kingdom, point: Point) {
    if (survey?.point === point && survey.revision === world.revision) return
    const request = { point, revision: world.revision }
    survey = request
    void surveyStrike(world, [...chosen, point].map(impactAt)).then(result => {
      if (signal.aborted || survey !== request) return
      survey.result = result
      paint()
    }).catch(report)
  }

  function impactDescription({ sites }: LegendaryImpact) {
    const warning = spell === 'moonfall' ? lakeImpact(sites.length) : outerRing ? ringImpact : permanentImpact
    return impactReward(warning, impactPoints(sites, owned, getTowns()))
  }

  const outlines = new Map<SVGPathElement, Scar>()
  function outline(path: SVGPathElement, center: Point) {
    const last = outlines.get(path)
    if (last && last.x === center.x && last.y === center.y && last.radius === impactRadius()) return
    const area = impactAt(center)
    path.setAttribute('d', impactPath(area))
    outlines.set(path, area)
  }

  function paint() {
    if (signal.aborted) return
    const camera = view()
    const { zoom } = camera
    const center = wizard()
    const point = fixed ?? (hover && target(hover))
    preview = anchor ?? point
    end = directional && anchor && point ? spellEnd(anchor, point, distance, spell) : undefined
    const valid = preview && reaches(preview, end) && chosen.every(p => reaches(p))
    const world = legendary && fixed ? terrain() : undefined
    if (world && fixed && valid) surveyTarget(world, fixed)
    else survey = undefined
    const description = preview && !valid ? outOfRange
      : fixed ? survey?.result ? impactDescription(survey.result) : surveyingImpact
      : volley ? volleyTarget(chosen.length + 1)
      : legendary ? chooseSite
      : directional ? anchor ? chooseEnd : drawDirection
      : chooseTarget
    if (description !== previousHint) {
      previousHint = description
      hint.textContent = description
    }
    confirm.disabled = !valid || !survey?.result
    const screenX = (p: Point) => innerWidth / 2 + (p.x - camera.x) * zoom
    const screenY = (p: Point) => innerHeight / 2 + (p.y * projection - camera.y) * zoom
    const ground = `scale(${zoom} ${zoom * projection})`
    if (townRange) towns.setAttribute('transform', `translate(${innerWidth / 2 - camera.x * zoom} ${innerHeight / 2 - camera.y * zoom}) scale(${zoom} ${zoom * projection})`)
    ring.setAttribute('cx', String(screenX(center)))
    ring.setAttribute('cy', String(screenY(center)))
    ring.setAttribute('rx', String(range * zoom))
    ring.setAttribute('ry', String(range * zoom * projection))
    if (legendary) {
      landings.forEach((landing, i) => {
        const point = chosen[i]
        landing.style.display = point ? '' : 'none'
        if (!point) return
        outline(landing, point)
        landing.setAttribute('transform', `translate(${screenX(point)} ${screenY(point)}) ${ground}`)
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
      outline(strike, preview)
      if (spell === 'moonfall') {
        strike.setAttribute('fill', world && valid ? '#70cfff' : 'currentColor')
        strike.setAttribute('fill-opacity', world ? '.58' : '.27')
      }
      return
    }
    footprint.setAttribute('width', String(2 * radius + Math.hypot(dx, dy)))
    footprint.setAttribute('transform', `${ground} rotate(${Math.atan2(dy, dx) * 180 / Math.PI})`)
    if (directional) cross.setAttribute('d', `M-6 0H6M0 -6V6M0 0L${dx * zoom} ${dy * zoom * projection}`)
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
    committed = commit(preview, end, survey?.result)
    if (committed) close()
  }
  function reset() {
    anchor = hover = undefined
    paint()
  }
  const screen = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY })
  const { close, cancelPress, signal } = bindTarget(layer, controls, cancel, {
    start(e) {
      hover = screen(e)
      if (directional && !anchor) {
        const start = target(hover)
        if (reaches(start)) anchor = start
      }
      paint()
    },
    hover(e) {
      if (fixed) return
      hover = screen(e)
      paint()
    },
    choose(e) {
      hover = screen(e)
      if (legendary) {
        // A second finger can turn a press into a pinch. Keep confirmed targets until release.
        if (fixed) chosen.length = 0
        fixed = undefined
        chooseLanding(hover)
      } else cast()
    },
    confirm(e) {
      if (e.target === mode) mode.click()
      else if (legendary && !fixed && hover) chooseLanding(hover)
      else cast()
    },
    reset,
    dismiss: () => dismiss(committed),
  })
  confirm.onclick = cast
  if (legendary) focus(range)
  else prepareSpell(spell, signal)
  paint()
  return { close, paint, cancelPress, legendary, spell }
}
