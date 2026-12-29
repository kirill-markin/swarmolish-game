import type { Race } from '../content/races.ts'
import type { UnitArt } from '../content/units.ts'
import type { Point } from '../world.ts'
import { directions } from '../facing.ts'
import { closeScale, fallenFrame, lyingFrame, unitFrame, unitViews } from './unit-sheet.ts'
import {
  eyeHeight, eyeTarget, eyeWidth, frontal, lidFrame, reliefColumns, reliefSize, reliefTop, surfaceSize, surfaceTop,
  unitParts, type BodyGuide, type MacroLayout, type Mark,
} from './macro-unit-layout.ts'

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
  function body([px,py,shown]: BodyGuide) {
    return point([px,py],shown)
  }
  const mirrored = swap && study.mirroredBody
  const guides = mirrored || study.body
  const landmarks = {
    shoulder: body(guides.shoulder), back: body(guides.back), leg: body(guides.leg),
    haunch: body(guides.haunch), tail: body(guides.tail), wing: body(guides.wing),
    eye: point(swap && farEye ? farEye : eye, visible),
    otherEye: point(swap ? eye : farEye ?? eye, visible && !!other),
    head: point(crown, true), chest: point(chest, true), paw: mirrored ? body(mirrored.paw) : point(paw, true),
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

function drawBodyDetail(ctx: Context, pose: MacroPose, gaze: ImageBitmap, left: number, top: number, z: number) {
  const { study: s, a, c, d, lift, page } = pose
  const { width, height } = ctx.canvas
  const k = page.layout.side / 160
  const unit = Math.abs(a*z)
  if (unit > 40) {
    const opacity = ctx.globalAlpha
    ctx.globalAlpha *= Math.min(1,(unit-40)/85)
    // Only decode scanlines in the viewport. The same source coordinates
    // continue through material boundaries and across breathing seams.
    const period = Math.abs(a) < .24 ? 8 : Math.abs(a) < .48 ? 4 : 2
    const step = surfaceSize/period
    const start = Math.max(0,Math.floor(-top/(d*z)))
    const end = Math.min(160,Math.ceil((height-top)/(d*z)+lift/k))
    for (let j=start;j<end;j++) {
      const line = s.surface[j]
      const y0 = pose.lifted(j), y1 = pose.lifted(j+1)
      const origin = left+c*y0*z
      const x0 = Math.floor(((a>0 ? 0 : width)-origin)/(a*z)-Math.abs(c/a))
      const x1 = Math.ceil(((a>0 ? width : 0)-origin)/(a*z)+Math.abs(c/a))
      for (let p=0;p<line.length;p+=2) {
        const begin = line.charCodeAt(p)-48, code = line.charCodeAt(p+1)-48
        if (begin>=x1) break
        const endX = Math.min(begin+Math.floor(code/6),x1)
        for (let i=Math.max(x0,begin);i<endX;) {
          const w = Math.min(period-i%period,endX-i)
          ctx.drawImage(gaze,code%6*surfaceSize+i%period*step,surfaceTop+j%period*step,w*step,step,i,y0,w,y1-y0)
          i+=w
        }
      }
    }
    ctx.globalAlpha = opacity
  }
  if (unit > 4) {
    const blend = ctx.globalAlpha * Math.min(1, (unit - 4) / 36)
    for (const [px,py,rx,ry,tilt,panel] of s.ornaments) {
      const row = pose.lifted(py)
      const sx = left + (a*px + c*row)*z, sy = top + d*row*z
      const reach = Math.max(rx,ry)*unit*1.15
      if (sx+reach<0 || sx-reach>=width || sy+reach<0 || sy-reach>=height) continue
      ctx.save()
      ctx.globalAlpha = blend*Math.min(.92,.20+rx*ry/160+unit/650)
      ctx.translate(px,row)
      ctx.scale(1,(pose.lifted(py+ry)-pose.lifted(py-ry))/(ry*2))
      ctx.rotate(tilt*Math.PI/8)
      ctx.drawImage(gaze, panel%reliefColumns*reliefSize, reliefTop+Math.floor(panel/reliefColumns)*reliefSize, reliefSize, reliefSize,
        -rx, -ry, rx*2, ry*2)
      ctx.restore()
    }
  }
}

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
    drawBodyDetail(ctx, pose, gaze, left, top, z)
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
