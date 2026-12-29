import type { Point } from '../world.ts'
import type { AtlasView, bindAtlas } from '../input/atlas.ts'
import type { MacroPart, MacroPose } from './macro-unit.ts'
import type { Body } from './inspection-sprites.ts'

type Camera = ReturnType<typeof bindAtlas>['inspectionCamera']
type Nearby = (x: number, y: number, radius: number) => Point | undefined
type Lock = { part: MacroPart, offset: Point }
type Subject = { body: Body, local: Point, lock?: Lock, target?: Point }

export function anatomicalPoint(pose: MacroPose, local: Point, radius: number, screen?: (point: Point) => boolean): Lock | undefined {
  let nearest: MacroPart | undefined, distance = Infinity, snap = false
  for (const part of Object.keys(pose.landmarks) as MacroPart[]) {
    const point = pose.landmarks[part]
    if (!point.visible) continue
    const d = Math.hypot(point.x - local.x, point.y - local.y)
    const eligible = d <= radius && (!screen || screen(point))
    if (snap && !eligible || snap === eligible && d >= distance) continue
    snap = eligible
    nearest = part
    distance = d
  }
  if (!nearest) return
  const p = pose.landmarks[nearest]
  return { part: nearest, offset: snap ? { x: 0, y: 0 } : { x: local.x - p.x, y: local.y - p.y } }
}

export function projectedAnchor(view: AtlasView, anchor: Point) {
  return { x: view.x + anchor.x / view.zoom, y: view.y + anchor.y / view.zoom }
}

export function inspectionFocus(camera: Camera, nearby: Nearby, pick: (p: Point) => Body | undefined) {
  const center = { x: 0, y: 0 }
  let anchor = camera.anchor
  let revision = camera.panRevision
  let previous = camera.view
  let subject: Subject | undefined
  let detail: Point | undefined
  let released = false
  let settleMs = 0
  let last: number | undefined

  function acquire(point: Point) {
    const body = pick(point)
    if (body) subject = { body, local: { x: point.x - body.feet.x, y: point.y - body.feet.y } }
    else detail = nearby(point.x, point.y, 22 / camera.view.zoom)
    settleMs = 100
  }
  let searched = !camera.panning && !camera.releasing
  if (searched) acquire(projectedAnchor(previous, anchor))

  function update(time: number, poseFor: (body: Body) => MacroPose | undefined) {
    const { view, panning, panRevision, releasing } = camera
    const { zoom } = view
    const dt = last === undefined ? 0 : Math.max(0, Math.min(50, time - last))
    last = time
    const pan = panning || revision !== panRevision
    revision = panRevision
    const inward = zoom > previous.zoom
    const outward = releasing || zoom < previous.zoom
    previous = view
    const moved = inward && Math.hypot(camera.anchor.x - anchor.x, camera.anchor.y - anchor.y) > 8
    if (pan || outward || moved) {
      anchor = pan ? center : camera.anchor
      subject = detail = undefined
      searched = false
      released = outward && !pan
    }
    if (pan || outward) return
    if (inward) {
      if (released) anchor = camera.anchor
      released = false
      detail = undefined
    }
    if (released) return
    const point = projectedAnchor(view, anchor)
    if (!searched) {
      acquire(point)
      searched = true
      if (!detail && !subject) return
    }
    let target: Point
    if (subject) {
      const { body, local } = subject
      if (subject.lock) body.elapsed += dt
      const pose = poseFor(body)
      if (!pose) return body
      if (!subject.lock) {
        subject.lock = anatomicalPoint(pose, local, 32 / zoom, mark => {
          const x = (body.feet.x + mark.x - view.x) * zoom, y = (body.feet.y + mark.y - view.y) * zoom
          return x >= -innerWidth / 2 && x < innerWidth / 2 && y >= -innerHeight / 2 && y < innerHeight / 2
        })
        if (!subject.lock) return body
        settleMs = 100
      }
      const { part, offset } = subject.lock
      // Visibility gates acquisition only. The far side still has a registered position.
      const mark = pose.landmarks[part]
      target = { x: body.feet.x + mark.x + offset.x, y: body.feet.y + mark.y + offset.y }
    } else {
      if (!detail) {
        detail = nearby(point.x, point.y, 22 / zoom)
        if (!detail) return
        settleMs = 100
      }
      target = detail
    }
    const previousTarget = subject?.target ?? target
    if (subject) subject.target = target
    const dx = target.x - point.x, dy = target.y - point.y
    const aligned = Math.hypot(dx, dy) * zoom <= .001
    if (inward || aligned) settleMs = 0
    if (!aligned && dt > 0) {
      // Ease only the remaining snap to the last pose. The stride moves in full.
      const remaining = settleMs ? Math.exp(-dt / 42) : 0
      camera.focus({
        x: view.x + dx - (previousTarget.x - point.x) * remaining,
        y: view.y + dy - (previousTarget.y - point.y) * remaining,
      })
    }
    settleMs = Math.max(0, settleMs - dt)
    return subject?.body
  }

  function revalidateGround(covers: (point: Point) => boolean) {
    if (detail && covers(detail)) detail = undefined
  }

  return { update, revalidateGround }
}
