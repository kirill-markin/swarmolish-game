import { projection, type Point } from '../world.ts'
import { heading, type WizardPose } from './wand.ts'
import { createWizardJourney } from './wizard-journey.ts'
import { wizardTargetRadius } from '../wizard.ts'
import type { AtlasView } from './atlas.ts'
import icon from '../generated/wizard.webp.ts'
import { wizardFrame } from '../rendering/wizard-frame.ts'

export type WizardControls = {
  initial: Point
  route: (from: Point, to: Point) => Promise<Point[]>
  moved: (point: Point, arrived: boolean) => void
  notice: (message: string) => void
}

export function bindWizard(surface: HTMLElement, { initial, route, moved, notice }: WizardControls,
  stop: () => void, report: (error: Error) => void, range: (point: Point) => void) {
  const magic = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  magic.id = 'magic'
  magic.setAttribute('aria-hidden', 'true')
  magic.innerHTML = `<g id="wizard-target" display="none">
      <ellipse/><ellipse/>
      <path d="M-12 -20H-5V-36H5V-20H12L0 -6Z"/>
    </g>
    <g id="journey"><polyline id="trail"/><use href="#trail"/><g/></g>
    <g id="destination">
      <title>Drag to change destination. Shift-drag to add a stop.</title>
      <ellipse rx="20" ry="32" stroke="none" pointer-events="all"/>
      <circle id="arcs" r="14" pathLength="100"/>
      <use href="#arcs"/><use href="#arcs"/>
    </g>`
  surface.append(magic)
  const marker = magic.querySelector<SVGGElement>('#wizard-target')!
  const arrow = marker.querySelector('path')!
  const outlines = marker.querySelectorAll('ellipse')
  const journey = magic.querySelector<SVGGElement>('#journey')!
  const trail = magic.querySelector('polyline')!
  const stops = journey.querySelector('g')!
  const destination = magic.querySelector<SVGGElement>('#destination')!
  const handle = document.createElement('button')
  handle.id = 'wizard'
  handle.disabled = true
  handle.innerHTML = `<span></span>
    <svg aria-hidden="true" viewBox="-35 -27 70 80">
      <g id="wizard-spark">
        <path fill="#ffbf42" stroke="#392031" stroke-width="2" d="M-2-11H2V-6H4V-3H7V-2H10V2H6V3H4V6H2V11H-2V6H-4V3H-6V2H-10V-2H-7V-3H-4V-6H-2Z"/>
        <path fill="#fff9cd" d="M-1-8H1V-1H7V1H1V8H-1V1H-7V-1H-1Z"/>
      </g>
      <use href="#wizard-spark" transform="translate(-16 -5) scale(.3)"/>
      <use href="#wizard-spark" transform="translate(16 6) scale(.4)"/>
    </svg>`
  const pin = handle.firstElementChild as HTMLElement
  pin.style.backgroundImage = 'url("' + icon + '")'
  pin.style.backgroundSize = wizardFrame.columns * 100 + '% ' + (wizardFrame.height + wizardFrame.shadowRows) * wizardFrame.rows / wizardFrame.height * 100 + '%'
  pin.style.backgroundPositionX = 100 * wizardFrame.initialFacing / (wizardFrame.columns - 1) + '%'
  const demo = pin.cloneNode() as HTMLElement
  demo.id = 'wizard-demo'
  demo.style.backgroundPositionX = 100 * heading(-1, 0) / (wizardFrame.columns - 1) + '%'
  document.querySelector('#demo')!.append(demo)
  surface.append(handle)

  let point = initial
  const stride = [1, 6, 0, 7, 2, 8, 0, 9]
  let view: AtlasView
  let detailed = false
  const trip = createWizardJourney(() => point, route, drawTrail, notice)
  function drawTrail() {
    stops.replaceChildren(...trip.stops.slice(0, -1).map(p => {
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      dot.setAttribute('cx', String(p.x))
      dot.setAttribute('cy', String(p.y))
      return dot
    }))
    if (trip.path.length) trail.setAttribute('points', [...trip.path, point].map(p => `${p.x},${p.y}`).join(' '))
    else trail.points.clear()
    position(view, detailed)
  }
  let drag: { id: number, append: boolean, startX: number, startY: number, x: number, y: number } | undefined
  let target: Point | undefined
  function inside(area: Point, p: Point) {
    return Math.hypot(p.x - area.x, p.y - area.y) <= wizardTargetRadius
  }
  let last = 0, walking = 0, facing: number = wizardFrame.initialFacing
  const pose: WizardPose = { ...point, frame: 0, facing, castPhase: 0 }
  const motion = matchMedia('(prefers-reduced-motion: reduce)')

  function position(next: AtlasView, battle: boolean) {
    const zooming = next.zoom !== view?.zoom
    view = next
    detailed = battle
    const { x, y, zoom } = view
    const left = innerWidth / 2 + (point.x - x) * zoom
    const top = innerHeight / 2 + (point.y * projection - y) * zoom
    const width = battle ? Math.max(30, 48 * zoom) : 40
    const height = battle ? Math.max(34, 78 * zoom) : 48
    handle.style.width = width + 'px'
    handle.style.height = height + 'px'
    handle.hidden = left < -width || left > innerWidth + width || top < -height || top > innerHeight + height
    handle.style.transform = 'translate(' + (left - width / 2) + 'px,' + (top - height * (battle ? .95 : .8)) + 'px)'
    if (target) {
      const tx = innerWidth / 2 + (target.x - x) * zoom
      const ty = innerHeight / 2 + (target.y * projection - y) * zoom
      const radius = wizardTargetRadius * zoom
      marker.setAttribute('transform', `translate(${tx} ${ty})`)
      for (const outline of outlines) {
        outline.setAttribute('rx', String(radius))
        outline.setAttribute('ry', String(radius * projection))
      }
      arrow.setAttribute('transform', `translate(0 ${-radius * projection})`)
    }
    if (zooming) {
      journey.style.setProperty('--pin', String(1 / zoom))
      handle.style.setProperty('--spark', String(Math.max(0, Math.min(1, (1 - zoom) / .4))))
    }
    const goal = trip.goal
    journey.style.display = drag && !drag.append ? 'none' : ''
    if (trip.path.length) {
      journey.setAttribute('transform', `translate(${innerWidth / 2 - x * zoom} ${innerHeight / 2 - y * zoom}) scale(${zoom} ${zoom * projection})`)
    }
    destination.style.display = drag || goal ? '' : 'none'
    if (drag || goal) {
      const tx = drag ? drag.x : left + (goal!.x - point.x) * zoom
      const ty = drag ? drag.y : top + (goal!.y - point.y) * projection * zoom
      destination.setAttribute('transform', `translate(${tx} ${ty}) scale(1 ${projection})`)
    }
  }

  function cancel() {
    drag = undefined
    handle.classList.remove('moving')
    if (view) position(view, detailed)
  }
  function beginDrag(e: PointerEvent) {
    if (handle.disabled || drag || e.button !== 0 || !e.isPrimary) return
    e.preventDefault()
    stop()
    handle.setPointerCapture(e.pointerId)
    handle.classList.add('moving')
    drag = { id: e.pointerId, append: e.shiftKey, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY }
  }
  handle.onpointerdown = destination.onpointerdown = beginDrag
  handle.onpointermove = e => {
    if (drag?.id !== e.pointerId) return
    drag.x = e.clientX
    drag.y = e.clientY
    position(view, detailed)
  }
  handle.onlostpointercapture = handle.onpointercancel = cancel
  window.addEventListener('blur', cancel)
  handle.onpointerup = e => {
    if (drag?.id !== e.pointerId) return
    if (Math.hypot(drag.startX - e.clientX, drag.startY - e.clientY) < 4) return cancel()
    const to = { x: view.x + (e.clientX - innerWidth / 2) / view.zoom,
      y: (view.y + (e.clientY - innerHeight / 2) / view.zoom) / projection }
    // The center is reachable even when the edge of the ring clips a tree.
    const drop = target && inside(target, to) ? target : to
    const request = drag.append ? trip.append(drop) : trip.replace(drop)
    cancel()
    void request.catch(report)
  }

  function tick(time: number, paused: boolean) {
    const dt = paused || !last ? 0 : Math.min(64, time - last)
    last = time
    if (dt && trip.walking) {
      walking += dt
      let budget = dt * Math.min(.8, Math.max(.09, .08 / view.zoom))
      let arrived = false
      while (budget > 0 && !arrived) {
        const next = trip.path.at(-1)!
        const dx = next.x - point.x, dy = next.y - point.y
        const distance = Math.hypot(dx, dy)
        if (distance) facing = heading(dx, dy)
        if (distance <= budget) {
          point = next
          trail.points.removeItem(trip.path.length)
          arrived = trip.reachVertex()
        } else point = { x: point.x + dx * budget / distance, y: point.y + dy * budget / distance }
        budget -= distance
      }
      if (arrived) stops.firstChild?.remove()
      if (!trip.path.length) trail.points.clear()
      else {
        const tail = trail.points.getItem(trip.path.length)
        tail.x = point.x
        tail.y = point.y
      }
      moved(point, arrived)
      position(view, detailed)
    }
    if (view) range(point)
    pose.x = point.x
    pose.y = point.y
    pose.facing = facing
    pose.frame = !motion.matches && trip.walking ? stride[Math.floor(walking / 110) % stride.length] : 0
    return pose
  }
  return {
    position, tick,
    get point() { return point },
    atTarget: () => !!target && inside(target, point),
    guide(area: Point | undefined) {
      target = area
      marker.style.display = area ? 'inline' : 'none'
      if (view) position(view, detailed)
    },
    setMovable(allowed: boolean) {
      handle.disabled = !allowed
      handle.title = handle.ariaLabel = allowed ? 'Drag to move your wizard' : 'Wizard'
      if (!allowed && (drag || trip.goal)) {
        trip.clear()
        stops.replaceChildren()
        trail.points.clear()
        cancel()
      }
    },
  }
}
