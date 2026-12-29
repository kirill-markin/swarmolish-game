import type { Race } from '../content/races.ts'
import type { UnitArt } from '../content/units.ts'
import type { Point } from '../world.ts'
import { directions } from '../facing.ts'
import { closeScale, fallenFrame, lyingFrame, unitFrame, unitViews } from './unit-sheet.ts'
import { eyeHeight, eyeTarget, eyeWidth, frontal, lidFrame, unitParts, type MacroLayout, type Mark } from './macro-unit-layout.ts'

export type MacroPage = { race: Race, art: UnitArt, layout: MacroLayout, image: ImageBitmap }
export type MacroCamera = Point & { zoom: number }
export type MacroClock = { elapsedMs: number, reducedMotion: boolean, running: boolean }
export type MacroPart = keyof MacroPose['landmarks']
export type MacroPose = ReturnType<typeof macroPose>

function blink(ms: number) {
  const phase = ms % 3470
  if (phase > 3080 && phase < 3330) return Math.round(4 * (1 - Math.abs(phase - 3205) / 125))
  return phase > 1040 && phase < 1370 ? 5 : phase > 2210 && phase < 2490 ? 6 : 0
}

// One registration for sampling, drawing and locking. All coordinates returned to
// the camera are projected world units from the actor's (elevation-adjusted) feet.
export function macroPose(page: MacroPage, direction: number, currentFrame: number, clock: MacroClock) {
  const { race, art, layout } = page
  const ms = clock.reducedMotion || currentFrame === fallenFrame ? 0 : clock.elapsedMs
  const frame = clock.running && currentFrame < 4 ? (currentFrame + Math.floor(ms * layout.fps / 1000)) % 4 : currentFrame
  const tile = unitFrame(art, direction, frame)
  const view = Math.round(direction * unitViews / directions) % unitViews
  const [column, dx, dy, signed, base, lean, crouch] = layout.poses[frame * unitViews + view]
  const study = layout.drawings[column]
  const k = layout.side / 160
  const width = Math.abs(signed), flip = Math.sign(signed)
  const a = signed / (closeScale * 160)
  const c = -flip * lean * width / (base * closeScale * 160)
  const d = (1 - crouch / base) * width / (closeScale * 160)
  const x = tile.width / 2 - tile.left + (dx + flip * (lean - width / 2)) / closeScale
  const y = unitFrame(art, 0, 0).feet - tile.feet + (dy - base + crouch) / closeScale
  const bottom = study.top + study.height
  const lying = frame === lyingFrame || frame === fallenFrame
  const seam = Math.min(bottom, Math.round(Math.max(study.eye[1] + 9, study.chest[1] + 6) * k))
  const breath = lying ? .36 : art === 'legendary' && race === 'humans' ? 0 : .95
  const lift = Math.min(bottom - seam, Math.round(k * breath * (.5 - .5 * Math.cos(ms * .0032))))
  // The chest moves rigidly. Below it the lift tapers continuously to zero at the soles.
  function lifted(py: number) {
    return lift ? py - lift / k * Math.min(1, (bottom - py * k) / (bottom - seam)) : py
  }
  function point([px, py]: Mark, visible: boolean) {
    const row = lifted(py)
    return { x: x + a * px + c * row, y: y + d * row, visible }
  }
  const { other, horse, otherHorse, horseVisible, crown, chest, paw, horns, visible } = study
  const swap = flip < 0 && (frontal(column) || column === 13)
  const eye = eyeTarget(race, art, study, column)
  const farEye = other ?? study.hiddenOther
  const farHorse = otherHorse ?? study.hiddenOtherHorse
  const landmarks = {
    eye: point(swap && farEye ? farEye : eye, visible),
    otherEye: point(swap ? eye : farEye ?? eye, visible && !!other),
    head: point(crown, true), chest: point(chest, true), paw: point(paw, true),
    mount: point(swap && farHorse ? farHorse : horse ?? chest, horseVisible),
    otherMount: point((swap ? horse : farHorse) ?? horse ?? chest, !!otherHorse),
    horn: point(horns?.[swap ? 1 : 0] ?? crown, !!horns),
    otherHorn: point(horns?.[swap ? 0 : 1] ?? crown, !!horns),
    feet: { x: 0, y: 0, visible: true },
  }
  const lid = lidFrame(column, blink(ms))
  return { page, frame, column, study, landmarks, lid, lift, lifted, seam, a, c, d, x, y }
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

// The caller owns clearing, global opacity and ground depth. Omit gaze for the
// intermediate figure. Every draw samples an atlas, never a camera-sized sprite.
export function drawMacroUnit(ctx: Context, pose: MacroPose, feet: Point, camera: MacroCamera, gaze?: ImageBitmap) {
  const { study: s, column, lift, seam, a, c, d, x, y, page, lid } = pose
  const { image, race, art, layout } = page
  const k = layout.side / 160
  const z = camera.zoom
  const left = (feet.x - camera.x + x) * z, top = (feet.y - camera.y + y) * z
  const { width, height } = ctx.canvas
  ctx.save()
  ctx.imageSmoothingEnabled = false
  ctx.transform(a * z, 0, c * z, d * z, left, top)
  const upper = seam - s.top
  if (lift) {
    ctx.drawImage(image, s.u, s.v, s.width, upper,
      s.left / k, (s.top - lift) / k, s.width / k, upper / k)
    ctx.drawImage(image, s.u, s.v + upper, s.width, s.height - upper,
      s.left / k, (seam - lift) / k, s.width / k, (s.height - upper + lift) / k)
  } else ctx.drawImage(image, s.u, s.v, s.width, s.height, s.left / k, s.top / k, s.width / k, s.height / k)
  if (gaze) {
    unitParts(race, art, s, column, lid, (mark, index, frame, w, h) => {
      const px = mark[0], py = pose.lifted(mark[1])
      const sx = left + (a * px + c * py) * z, sy = top + d * py * z
      const rx = (Math.abs(w * a) + Math.abs(h * c)) * z / 2, ry = h * d * z / 2
      if (sx + rx < 0 || sx - rx >= width || sy + ry < 0 || sy - ry >= height) return
      ctx.save()
      ctx.translate(px, py)
      ctx.scale(Math.sign(w), 1)
      ctx.drawImage(gaze, frame * eyeWidth, index * eyeHeight, eyeWidth, eyeHeight,
        -Math.abs(w) / 2, -h / 2, Math.abs(w), h)
      ctx.restore()
    })
  }
  ctx.restore()
}
