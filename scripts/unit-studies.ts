import type { Race } from '../src/content/races.ts'
import type { UnitArt } from '../src/content/units.ts'
import { eyeHeight, eyeWidth, irises, lidFrame, unitParts, type Mark, type Study } from '../src/rendering/macro-unit-layout.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { hiddenProfiles, impHorns, mounts, obscuredHead, restMarks, study } from './unit-features.ts'
import { ornaments } from './unit-ornaments.ts'
import { inlay } from './unit-inlay.ts'

function landmarks(race: Race, art: UnitArt, column: number, image: ReturnType<typeof inlay>, size: number, target: number) {
  const face = study(race, art, column)
  const rest = restMarks(race, art, column)
  const rear = rest?.hiddenEye ?? obscuredHead(race, art, column)
  const partial = race === 'demons' && art === 'legendary' && [4,5,27,30,32].includes(column)
  // The Archangel's raised gauntlet covers the visor during the east windup.
  const covered = race === 'humans' && art === 'eliteGuard' && column === 22
  const unit = 160 / size
  const { left, top, width, height } = image
  // Project guide points back onto the cutout. This keeps folded limbs and
  // silhouettes with negative space selectable in the rear and resting views.
  function nearest(x: number, y: number): Mark {
    let best = Infinity, hit = 0
    for (let j = top; j < top + height; j += 3) {
      for (let i = left; i < left + width; i += 3) {
        const p = j * size + i
        if (!image.pixels[p]) continue
        const score = (i - x) ** 2 + (j - y) ** 2
        if (score < best) {
          best = score
          hit = p
        }
      }
    }
    return [Math.round(hit % size * unit), Math.round(Math.floor(hit / size) * unit)]
  }
  const middle = left + width / 2
  const chest = rest?.chest ?? nearest(middle, top + height * .6)
  const mount = race === 'humans' ? mounts[art]?.[column] : undefined
  const horseVisible = !!mount && !('hidden' in mount)
  const horse: Mark | undefined = mount && ('hidden' in mount ? mount.hidden : [mount[0], mount[1]])
  const otherHorse: Mark | undefined = horseVisible && mount.length === 4 ? [mount[2], mount[3]] : undefined
  const hiddenOtherHorse = mount && 'hidden' in mount ? mount.hiddenOther : undefined
  const hiddenOther = race === 'humans' ? hiddenProfiles[art]?.[column] : undefined
  const horn = race === 'demons' && art === 'worker' ? impHorns[column] : undefined
  const horns: Study['horns'] = horn && [[horn[0], horn[1]], [horn[2], horn[3]]]
  const eye: Mark = face ? [face[0], face[1]] : horn ? [horn[0], horn[1] + 14] : rear ?? nearest(middle, top + height * .33)
  const other: Mark | undefined = face?.length === 4 ? [face[2], face[3]]
    : !face && horn ? [horn[2], horn[3] + 14] : undefined
  const crown = rest?.crown ?? nearest((other ? (eye[0] + other[0]) / 2 : eye[0]) / unit, top + height * .14)
  const paw = rest?.paw ?? nearest(middle + width * .18, top + height * .95)
  const parts = ornaments(race, art, column, eye, crown, chest, paw, image.pixels, size, target)
  return { ...parts, eye, other, hiddenOther, horse, otherHorse, hiddenOtherHorse, horseVisible,
    horns,
    visible: !!face && !covered || partial, partial }
}

// Clear the painted pupil as well as the glint under the moving lids. Match
// the socket to the surrounding skin, keeping the brow and silhouette intact.
function sockets(race: Race, art: UnitArt, column: number, drawing: Study, image: Uint32Array, size: number) {
  const scale = size / 160
  unitParts(race, art, drawing, column, 0, ([x,y], row, frame, w, h) => {
    if (row > irises.length) return
    const kind = irises[row]
    if (kind === 'bell' || kind === 'lens' || kind === 'furnace') return
    const horn = row === irises.length
    const human = race === 'humans'
    const skin = kind === 'horse' ? 0xff254583 : art === 'archerVeteran' ? 0xff4872ae : 0xff86c1fc
    const radius = column === 31 && !human && !horn ? .72 : .56
    const rx = Math.abs(w) * scale * radius, ry = h * scale * (human ? .7 : .68)
    const cx = x * scale, cy = y * scale
    for (let j = Math.floor(cy - ry); j < cy + ry; j++) for (let i = Math.floor(cx - rx); i < cx + rx; i++) {
      const index = j * size + i
      const color = image[index], r = color & 255, g = color >>> 8 & 255, b = color >>> 16 & 255
      if (!color || ((i - cx) / rx) ** 2 + ((j - cy) / ry) ** 2 > 1) continue
      if (kind === 'visor') {
        if (b > r * 1.4 && b > 90) image[index] = 0xff260f21
      } else if (horn) {
        if (g > 104 && r > 165) image[index] = 0xff351f59
      } else if (human) {
        if (r < 108 && g < 84 || b > 154 && g > 155 && r > 145) image[index] = skin
      } else if (g > 99 && (kind === 'jade' || b < 85 || r > 210 && g > 180)) image[index] = 0xff25102c
    }
  })
}

export function paintStudies(race: Race, art: UnitArt, actions: OffscreenCanvas, rests: readonly OffscreenCanvas[], gaze: OffscreenCanvas) {
  const target = actions.height === 160 ? 480 : Math.min(actions.height * 2, 576)
  const cells: { drawing: Study, image: Uint32Array, size: number }[] = []
  for (const source of [actions, ...rests]) {
    const side = source.height
    const scale = Math.ceil(target / side)
    const size = side * scale
    const data = source.getContext('2d')!.getImageData(0, 0, source.width, side).data
    const colors = new Uint32Array(data.buffer, data.byteOffset, data.length / 4)
    for (let x = 0; x < source.width; x += side) {
      const image = inlay(race, art, colors.subarray(x), source.width, side, scale)
      const { left, top, width, height } = image
      const marks = landmarks(race, art, cells.length, image, size, target)
      const drawing = { u: 0, v: 0, width, height, left, top, ...marks }
      sockets(race, art, cells.length, drawing, image.pixels, size)
      const ratio = target / size
      drawing.width = Math.ceil(width * ratio)
      drawing.height = Math.ceil(height * ratio)
      drawing.left = Math.round(left * ratio)
      drawing.top = Math.round(top * ratio)
      cells.push({ drawing, image: image.pixels, size })
    }
  }
  const area = cells.reduce((sum, { drawing: d }) => sum + d.width * d.height, 0)
  const limit = Math.ceil(Math.sqrt(area) * 1.1)
  let width = 0, height = 0, x = 0, y = 0
  for (const { drawing } of [...cells].sort((a,b) => b.drawing.height - a.drawing.height)) {
    if (x + drawing.width > limit) {
      x = 0
      y = height
    }
    drawing.u = x
    drawing.v = y
    x += drawing.width
    width = Math.max(width, x)
    height = Math.max(height, y + drawing.height)
  }
  if (Math.max(width, height) > 2560) throw new RangeError(`Oversize ${race} ${art} study: ${width} × ${height}`)
  const { canvas, ctx } = pixels(width, height)
  const result = ctx.createImageData(width, height)
  const out = new Uint32Array(result.data.buffer)
  for (const { drawing: d, image, size } of cells) {
    for (let j = 0; j < d.height; j++) {
      const row = Math.floor((d.top + j + .5) * size / target) * size
      const at = (d.v + j) * width + d.u
      if (target === size) out.set(image.subarray(row + d.left, row + d.left + d.width), at)
      else for (let i = 0; i < d.width; i++) out[at+i] = image[row + Math.floor((d.left + i + .5) * size / target)]
    }
  }
  ctx.putImageData(result, 0, 0)
  for (const [column, { drawing: d }] of cells.entries()) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(d.u, d.v, d.width, d.height)
    ctx.clip()
    ctx.translate(d.u - d.left, d.v - d.top)
    ctx.scale(target / 160, target / 160)
    unitParts(race, art, d, column, lidFrame(column, 0), ([cx,cy], row, frame, w, h) => {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.scale(Math.sign(w), 1)
      ctx.drawImage(gaze, frame * eyeWidth, row * eyeHeight, eyeWidth, eyeHeight, -Math.abs(w) / 2, -h / 2, Math.abs(w), h)
      ctx.restore()
    })
    ctx.restore()
  }
  return { canvas, side: target, drawings: cells.map(c => c.drawing) }
}
