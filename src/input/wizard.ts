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
    <g id="destination">
      <circle id="arcs" r="14" pathLength="100"/>
      <use href="#arcs"/><use href="#arcs"/>
    </g>`
  surface.append(magic)
  const ring = magic.querySelector('g')!
  const journey = magic.querySelector<SVGGElement>('#journey')!
  const trail = magic.querySelector('polyline')!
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
  surface.append(handle)

  let point = initial
  const stride = [1, 6, 0, 7, 2, 8, 0, 9]
  let view: AtlasView
  let detailed = false
  let order = 0, index = 0
  let path: Point[] = []
  let mouse: Point | undefined
  let drag: { id: number, startX: number, startY: number, x: number, y: number } | undefined
  let goal: Point | undefined
  let last = 0, elapsed = 0, walking = 0, facing: number = wizardFrame.initialFacing
  const pose: WizardPose = { ...point, frame: 0, facing, castPhase: 0 }
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let pinFacing: number | undefined

  function groundPoint(x: number, y: number): Point {
    return { x: view.x + (x - innerWidth / 2) / view.zoom,
      y: (view.y + (y - innerHeight / 2) / view.zoom) / projection }
  }

  function clearMouse() {
    mouse = undefined
  }
  surface.addEventListener('pointermove', e => {
    mouse = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : undefined
  }, true)
  surface.addEventListener('pointerleave', clearMouse)
  surface.addEventListener('pointercancel', clearMouse)
  window.addEventListener('blur', clearMouse)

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
    if (zooming) {
      journey.style.setProperty('--pin', String(1 / zoom))
      handle.style.setProperty('--spark', String(Math.max(0, Math.min(1, (1 - zoom) / .4))))
    }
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
    const to = groundPoint(e.clientX, e.clientY)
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
    if (!paused && index === path.length && mouse) {
      const target = groundPoint(mouse.x, mouse.y)
      const dx = target.x - point.x, dy = target.y - point.y
      if (dx || dy) facing = heading(dx, dy)
    }
    if (!detailed && pinFacing !== facing) {
      pinFacing = facing
      pin.style.backgroundPositionX = 100 * facing / (wizardFrame.columns - 1) + '%'
    }
    pose.x = point.x
    pose.y = point.y
    pose.facing = facing
    if (motion.matches) pose.frame = 0
    else if (index < path.length) pose.frame = stride[Math.floor(walking / 110) % stride.length]
    else {
      const idle = Math.abs(elapsed % 4200 - 4070)
      pose.frame = idle < 65 ? 5 : idle < 130 ? 12 : 0
    }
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
