import { projection, type Point } from '../world.ts'
import { heading, type WizardPose } from './wand.ts'
import { wizardRadius } from '../wizard.ts'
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
  stop: () => void, report: (error: Error) => void) {
  const magic = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  magic.id = 'magic'
  magic.setAttribute('aria-hidden', 'true')
  const circle = `<ellipse rx="${wizardRadius}" ry="${wizardRadius * projection}"/>`
  magic.innerHTML = `<g>${circle}${circle}</g>
    <g id="journey"><polyline id="trail"/><use href="#trail"/></g>
    <path id="destination" d="M-11 0L0 -11 11 0 0 11Z"/>`
  surface.append(magic)
  const ring = magic.querySelector('g')!
  const journey = magic.querySelector<SVGGElement>('#journey')!
  const trail = magic.querySelector('polyline')!
  const destination = magic.querySelector('path')!
  const handle = document.createElement('button')
  handle.id = 'wizard'
  handle.disabled = true
  handle.innerHTML = '<span></span>'
  const pin = handle.firstElementChild as HTMLElement
  pin.style.backgroundImage = 'url("' + icon + '")'
  pin.style.backgroundSize = wizardFrame.columns * 100 + '% ' + (wizardFrame.height + wizardFrame.shadowRows) * wizardFrame.rows / wizardFrame.height * 100 + '%'
  pin.style.backgroundPositionX = 100 / (wizardFrame.columns - 1) + '%'
  surface.append(handle)

  let point = initial
  const stride = [1, 0, 2, 0]
  let view: AtlasView
  let detailed = false
  let order = 0, index = 0
  let path: Point[] = []
  let drag: { id: number, startX: number, startY: number, x: number, y: number } | undefined
  let goal: Point | undefined
  let last = 0, elapsed = 0, walking = 0, facing: number = wizardFrame.initialFacing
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
    ring.setAttribute('transform', `translate(${left} ${top}) scale(${zoom})`)
    if (zooming) journey.style.setProperty('--pin', String(1 / zoom))
    journey.style.display = drag ? 'none' : ''
    if (index < path.length) {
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
  handle.onpointerdown = e => {
    if (handle.disabled || drag || e.button !== 0 || !e.isPrimary) return
    e.preventDefault()
    stop()
    handle.setPointerCapture(e.pointerId)
    handle.classList.add('moving')
    drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY }
  }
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
    const id = ++order
    index = 0
    path = []
    trail.points.clear()
    const to = { x: view.x + (e.clientX - innerWidth / 2) / view.zoom,
      y: (view.y + (e.clientY - innerHeight / 2) / view.zoom) / projection }
    goal = to
    cancel()
    void route(point, to).then(waypoints => {
      if (id !== order) return
      path = waypoints
      goal = path.at(-1)
      if (goal) {
        // Anchor the dashes at the destination so only the end at the wizard's feet moves.
        trail.setAttribute('points', [point, ...path].reverse().map(p => `${p.x},${p.y}`).join(' '))
      } else notice('Your wizard needs a reachable spot on land.')
      position(view, detailed)
    }).catch(reason => {
      if (id !== order) return
      goal = undefined
      position(view, detailed)
      report(reason)
    })
  }

  function tick(time: number, paused: boolean) {
    const dt = paused || !last ? 0 : Math.min(64, time - last)
    last = time
    elapsed += dt
    if (dt && index < path.length) {
      walking += dt
      let budget = dt * Math.min(.8, Math.max(.09, .08 / view.zoom))
      while (budget > 0 && index < path.length) {
        const next = path[index]
        const dx = next.x - point.x, dy = next.y - point.y
        const distance = Math.hypot(dx, dy)
        if (distance) facing = heading(dx, dy)
        if (distance <= budget) {
          point = next
          trail.points.removeItem(path.length - index)
          index++
        } else point = { x: point.x + dx * budget / distance, y: point.y + dy * budget / distance }
        budget -= distance
      }
      const arrived = index === path.length
      if (arrived) {
        goal = undefined
        trail.points.clear()
      } else {
        const tail = trail.points.getItem(path.length - index)
        tail.x = point.x
        tail.y = point.y
      }
      moved(point, arrived)
      position(view, detailed)
    }
    pose.x = point.x
    pose.y = point.y
    pose.facing = facing
    if (motion.matches) pose.frame = 0
    else if (index < path.length) pose.frame = stride[Math.floor(walking / 220) % 4]
    else pose.frame = elapsed % 4200 > 3940 ? 5 : 0
    return pose
  }
  return {
    position, tick,
    setMovable(allowed: boolean) {
      handle.disabled = !allowed
      handle.title = handle.ariaLabel = allowed ? 'Drag to move your wizard' : 'Wizard'
      if (!allowed && (drag || goal)) {
        order++
        path = []
        goal = undefined
        trail.points.clear()
        cancel()
      }
    },
  }
}
