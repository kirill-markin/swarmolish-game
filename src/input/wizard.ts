import { projection, type Point } from '../world.ts'
import { wizardRadius } from '../wizard.ts'
import type { AtlasView } from './atlas.ts'
import icon from '../generated/wizard.webp.ts'
import { wizardFrame } from '../rendering/wizard-frame.ts'

export type WizardPose = Point & { facing: number, frame: number }

const heading = (dx: number, dy: number) => (Math.round(Math.atan2(dy, dx) * 4 / Math.PI) + 8) % 8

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
  magic.innerHTML = `<g>${circle}${circle}<path id="destination"/></g>`
  surface.append(magic)
  const ring = magic.querySelector('g')!
  const destination = magic.querySelector('path')!
  const handle = document.createElement('button')
  handle.id = 'wizard'
  handle.title = handle.ariaLabel = 'Drag to move your wizard'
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
  let last = 0, elapsed = 0, walking = 0, facing = 1, casting = -Infinity, aim = 1
  const pose: WizardPose = { ...point, frame: 0, facing }
  const motion = matchMedia('(prefers-reduced-motion: reduce)')

  function position(next: AtlasView, battle: boolean) {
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
    if (drag || goal) {
      const dx = drag ? (drag.x - left) / zoom : goal!.x - point.x
      const dy = drag ? (drag.y - top) / zoom : (goal!.y - point.y) * projection
      const r = 6 / zoom
      destination.setAttribute('d', `M0 0L${dx} ${dy}m${-r} 0l${r} ${-r/2} ${r} ${r/2} ${-r} ${r/2}z`)
    } else destination.removeAttribute('d')
  }

  function cancel() {
    drag = undefined
    handle.classList.remove('moving')
    if (view) position(view, detailed)
  }
  handle.onpointerdown = e => {
    if (drag || e.button !== 0 || !e.isPrimary) return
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
    const to = { x: view.x + (e.clientX - innerWidth / 2) / view.zoom,
      y: (view.y + (e.clientY - innerHeight / 2) / view.zoom) / projection }
    goal = to
    cancel()
    void route(point, to).then(waypoints => {
      if (id !== order) return
      path = waypoints
      goal = path.at(-1)
      if (!goal) notice('Your wizard needs a reachable spot on land.')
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
      let budget = dt * Math.min(1.6, Math.max(.18, .16 / view.zoom))
      while (budget > 0 && index < path.length) {
        const next = path[index]
        const dx = next.x - point.x, dy = next.y - point.y
        const distance = Math.hypot(dx, dy)
        if (distance) facing = heading(dx, dy)
        if (distance <= budget) {
          point = next
          index++
        } else point = { x: point.x + dx * budget / distance, y: point.y + dy * budget / distance }
        budget -= distance
      }
      const arrived = index === path.length
      if (arrived) goal = undefined
      moved(point, arrived)
      position(view, detailed)
    }
    const age = elapsed - casting
    pose.x = point.x
    pose.y = point.y
    pose.facing = age < 320 ? aim : facing
    if (age < 320) pose.frame = age < 105 && !motion.matches ? 3 : 4
    else if (motion.matches) pose.frame = 0
    else if (index < path.length) pose.frame = stride[Math.floor(walking / 110) % 4]
    else pose.frame = elapsed % 4200 > 3940 ? 5 : 0
    return pose
  }
  return {
    position, tick,
    cast(target: Point) {
      if (elapsed - casting < 280) return
      casting = elapsed
      aim = target.x === point.x && target.y === point.y ? facing : heading(target.x - point.x, target.y - point.y)
    },
  }
}
