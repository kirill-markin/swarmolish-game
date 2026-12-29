import type { Race } from '../src/content/races.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { residentPose as pose } from '../src/rendering/residents.ts'
import { unitFrames, unitViews } from '../src/rendering/unit-sheet.ts'

const ink = '#29182e'
const amber = '#ffcb56'
const gleam = '#fff3b2'
const leather = '#8b452a'
const linen = '#fff3d4'
const flax = '#debb92'
const plum = '#662348'
const scarlet = '#de413d'
const hot = '#ff7950'
const pine = '#185060'
const jade = '#239589'
const mint = '#66debb'

type Brush = ReturnType<typeof pixels>
type Turn = { forward: number, side: number }
const turns: Turn[] = [
  { forward: 1, side: 0 }, { forward: .74, side: .74 }, { forward: 0, side: 1 },
  { forward: .74, side: -.74 }, { forward: 0, side: -1 },
]

function cap({ oval, line, box }: Brush, { forward, side }: Turn) {
  const x = Math.round(8 * forward)
  oval(0, 0, 18, 15, ink)
  oval(0, 0, 16, 13, '#773523')
  for (const i of [-12, -6, 0, 6, 12]) {
    const y = 10 - Math.abs(i / 3)
    oval(i, y, 5, 5, ink)
    oval(i, y, 3, 3, '#9d4b28')
  }
  if (side >= 0) {
    oval(x, 5, 11, 9, '#c16a42')
    oval(x + 1, 4, 10, 8, '#ffb77a')
    oval(x, 3, 9, 6, '#ffd79b')
    for (const i of side === 0 ? [4] : [-4, 5]) {
      box(x + i, 3, 4, 6, ink)
      box(x + i, 3, 2, 2, linen)
      line(x + i - 1, 2, x + i + 2, 1, leather, 1)
    }
    line(x, 10, x + 3, 10, '#a44a38', 2)
    oval(x - 9, 8, 2, 1, '#ff8364')
    oval(x - 8, 0, 5, 5, '#904121')
    oval(x - 3, -1, 4, 4, '#a34a24')
    line(x - 9, -1, x - 8, 1, '#e78c3f', 2)
  }
  const back = side < 0
  const y = back ? -1 : -12
  oval(-2, y, 19, 13, ink)
  oval(-2, y, 17, 11, '#b9877c')
  oval(-3, y - 2, 16, 9, flax)
  oval(-5, y - 3, 13, 8, linen)
  line(-16, y + 1, -12, y + 3, flax, 2)
  line(-10, y + 4, -5, y + 5, flax, 2)
  for (let i = -15; i <= 15; i += 6) {
    const hem = y + 9 - Math.round(i * i / 47)
    oval(i - 2, hem, 4, 3, '#b9877c')
    oval(i - 2, hem - 1, 3, 2, linen)
  }
  const knot = -Math.round(15 * forward)
  if (back || forward > 0) {
    const hem = back ? 10 : -1
    oval(knot, hem, 7, 5, ink)
    oval(knot - 3, hem - 1, 4, 3, jade)
    oval(knot + 3, hem, 3, 3, pine)
    line(knot - 3, hem + 2, knot - 7, hem + 9, pine, 4)
    line(knot - 3, hem + 2, knot - 6, hem + 7, jade, 2)
    box(knot - 1, hem - 1, 3, 3, mint)
  }
}

function horns({ oval, box, line }: Brush, { forward, side }: Turn) {
  for (const s of [-1, 1]) {
    const x = s * 15 - Math.round(forward * 5)
    line(x, 3, x + s * 9, -4, ink, 6)
    line(x + 1, 3, x + s * 12, -5, ink, 3)
    line(x + 2, 3, x + s * 10 + 1, -3, scarlet, 3)
  }
  oval(0, 0, 17, 16, ink)
  oval(0, 0, 15, 14, plum)
  oval(-1, -2, 14, 12, scarlet)
  oval(-5, -7, 8, 5, hot)
  if (side >= 0) {
    const x = Math.round(forward * 8)
    oval(x, 6, 10, 8, '#ad2d3c')
    oval(x, 5, 9, 7, scarlet)
    for (const s of side === 0 ? [0] : [-1, 1]) {
      const eye = x + s * 6 + (s === 0 ? 3 : 0)
      oval(eye, 5, 5, 5, ink)
      oval(eye, 5, 3, 3, amber)
      box(eye, 3, 2, 4, gleam)
    }
    line(x, 11, x + 4, 10, ink, 2)
    box(x + 1, 11, 2, 3, linen)
  }
  // Two swept-back horns, with the far one foreshortened in profile.
  for (const s of [1, -1]) {
    const x = Math.round(s * (12 - forward * 3) - forward * 6)
    const y = s === 1 && forward ? -13 : -8
    const tip = x + Math.round(7 * s - 5 * forward)
    oval(x, y, 7, 7, ink)
    line(x - 4, y - 4, tip - 4, y - 12, ink, 9)
    line(tip - 3, y - 10, tip, y - 17, ink, 5)
    line(x - 3, y - 3, tip - 2, y - 10, '#ba795e', 6)
    line(tip - 1, y - 8, tip + 1, y - 15, linen, 3)
    line(x - 3, y - 3, tip - 2, y - 9, flax, 3)
    line(x - 3, y - 1, x + 2, y - 3, '#8e4d45', 2)
  }
}

function basket({ oval, box, line }: Brush, race: Race) {
  oval(0, 5, 12, 9, ink)
  oval(0, 5, 10, 7, leather)
  for (let y = 5; y <= 10; y += 4) line(-8, y, 6, y, '#cc7934', 2)
  for (const x of [-7, -1, 5]) line(x, 5, x + 1, 11, '#713630', 2)
  oval(0, 0, 13, 6, ink)
  oval(0, 0, 11, 4, '#e89339')
  oval(0, -1, 10, 3, leather)
  for (const [x, y] of [[-6, -4], [4, -6], [-1, -3]]) {
    oval(x, y, 4, 4, race === 'humans' ? '#6d822b' : plum)
    oval(x, y - 1, 3, 3, race === 'humans' ? '#adce32' : hot)
    box(x - 2, y - 3, 3, 2, gleam)
    if (race === 'humans') line(x, y - 4, x + 1, y - 6, pine, 2)
    else line(x - 1, y - 2, x, y - 6, amber, 3)
  }
}

function mallet({ line, box }: Brush, frame: number, turn: Turn) {
  const lifted = frame === pose.raise
  const x = lifted ? -3 : Math.round(5 + 9 * turn.forward)
  const y = lifted ? -24 : frame === pose.tap ? Math.round(-2 + 5 * turn.side) : -10
  line(-3, -3, x - 3, y - 3, ink, 7)
  line(-1, -1, x - 1, y - 1, '#ce7b38', 3)
  box(x - 10, y - 7, 21, 14, ink)
  box(x - 8, y - 5, 17, 10, '#995031')
  box(x - 8, y - 5, 17, 4, '#efac55')
  for (const i of [-6, 4]) {
    box(x + i, y - 5, 3, 10, '#5e5263')
    box(x + i, y - 5, 3, 4, linen)
  }
  if (frame === pose.tap) {
    line(x - 6, y + 8, x - 11, y + 10, amber, 3)
    line(x + 7, y + 7, x + 13, y + 4, gleam, 3)
    box(x + 1, y + 10, 3, 4, gleam)
  }
}

function figure(brush: Brush, race: Race, turn: Turn, frame: number) {
  const { ctx, oval, line, box } = brush
  const { forward, side } = turn
  const demon = race === 'demons'
  const dark = demon ? '#432753' : pine, cloth = demon ? '#8751a6' : jade
  const light = demon ? '#c488da' : mint, skin = demon ? scarlet : '#ffc180'
  const head = demon ? horns : cap
  function at(x: number, y: number, draw: () => void) {
    ctx.save()
    ctx.translate(Math.round(x), Math.round(y))
    draw()
    ctx.restore()
  }
  function shoe(x: number, y: number) {
    oval(x, y - 5, 7, 5, ink)
    oval(x, y - 6, 5, 3, demon ? plum : leather)
    line(x - 3, y - 7, x, y - 8, demon ? hot : '#df9050', 2)
  }
  if (frame === pose.fall) {
    shoe(-24, -10)
    oval(-7, -12, 19, 11, ink)
    oval(-7, -12, 17, 9, dark)
    oval(-10, -15, 12, 5, cloth)
    shoe(-26, -1)
    at(15, demon ? -14 : -18, () => head(brush, turns[3]))
    oval(-1, -3, 7, 4, ink)
    oval(-1, -3, 5, 2, skin)
    return
  }
  const run = frame >= pose.run && frame <= pose.bound
  const stride = frame <= pose.bound ? [0, 1, -1][frame % 3] : 0
  const work = frame === pose.gather || frame === pose.kneel
  const repair = frame === pose.raise || frame === pose.tap || frame === pose.rebound
  const bend = work ? 8 : frame === pose.tap ? 4 : 0
  const lean = run ? 8 : bend * .6
  const x = Math.round(lean * forward), y = bend + Math.round(lean * side * .45) - (stride ? run ? 3 : 1 : 0)
  if (demon) {
    const end = -Math.round(21 + forward * 10)
    const tip = -24 + stride * 3 + bend
    for (const [width, color] of [[7, ink], [3, scarlet]] as const) {
      const r = Math.floor(width / 2)
      line(-r, -17 - r, end + 5 - r, -10 - r, color, width)
      line(end + 5 - r, -10 - r, end - r, tip - r, color, width)
    }
    oval(end, tip, 6, 5, ink)
    oval(end, tip, 4, 3, scarlet)
    line(end - 3, tip - 3, end, tip - 7, hot, 3)
  }
  for (const s of [-1, 1]) {
    const step = s * stride * (run ? 18 : 11)
    const foot = Math.round(s * side * -7 + step * forward)
    const depth = Math.round(s * forward * 4 + step * side * .55)
    const sole = depth - Math.abs(depth)
    line(-5, -21, foot - 5, sole - 10, ink, 11)
    line(-3, -21, foot - 3, sole - 10, demon ? scarlet : '#bf8056', 7)
    shoe(foot + Math.round(forward * 3), sole)
  }
  at(x, y, () => {
    const free = repair ? -14 : Math.round(side * (run ? 21 : 17) - forward * (run ? 25 : 12))
    const swing = frame < pose.tap ? stride * (run ? 9 : 5) : 0
    line(free * .45 - 6, -36, free + swing - 6, -28, ink, 12)
    line(free * .45 - 4, -35, free + swing - 4, -26, cloth, 8)
    oval(free + swing, -22, 6, 6, ink)
    oval(free + swing, -23, 4, 4, skin)
    oval(0, -25, 16, 15, ink)
    oval(0, -24, 14, 12, dark)
    oval(-2, -27, 12, 9, cloth)
    line(-11, -25, 5, -24, light, 3)
    oval(0, -27, 13, 4, leather)
    box(-11, -30, 21, 3, '#bb6632')
    box(Math.round(forward * 8) - 2, -28, 5, 4, amber)
    if (!demon && side >= 0) {
      oval(Math.round(forward * 7), -21, 8, 6, flax)
      oval(Math.round(forward * 7), -22, 7, 4, linen)
    }
    const arm = Math.round(forward * 10 - side * 12)
    const hand = repair ? Math.round(10 * forward + 16) : arm + (run ? Math.round(forward * 5 - side * 6) : 0)
    const reach = frame === pose.raise ? -39 : repair ? -25 : frame === pose.sort ? -32 : run ? -28 : -22
    const load = Math.round(forward * 22 - side * (run ? 21 : 15))
    function hands() {
      if (!repair && frame !== pose.kneel) at(load, -23 + side * 5 - (work || run ? 6 : 0), () => basket(brush, race))
      const shoulder = repair ? 10 : arm
      line(shoulder - 6, -37, hand - 6, reach - 6, ink, 13)
      line(shoulder - 4, -36, hand - 4, reach - 4, cloth, 9)
      oval(shoulder, -32, 6, 5, light)
      if (repair) at(hand, reach, () => mallet(brush, frame, turn))
      if (frame === pose.sort) {
        oval(hand - 4, reach - 4, 6, 6, ink)
        oval(hand - 4, reach - 4, 4, 4, demon ? hot : '#a9cf38')
        box(hand - 6, reach - 7, 3, 2, gleam)
      }
      oval(hand, reach, 6, 6, ink)
      oval(hand, reach, 4, 4, skin)
      box(hand - 3, reach - 3, 4, 2, demon ? hot : linen)
    }
    if (side < 0 && !repair) hands()
    at(2 * forward, -48 + (frame === pose.gather ? 3 : 0), () => head(brush, turn))
    if (side >= 0 || repair) hands()
  })
}

// Author at the native inspection grid. West reflects the complete pose about its sole.
export const residentCell = 128
export function residentArt(race: Race) {
  const sheet = pixels(unitViews * residentCell, unitFrames * residentCell)
  const { ctx } = sheet
  const views = [0, 1, 2, 1, 0, 3, 4, 3]
  for (let frame = 0; frame < unitFrames; frame++) {
    for (const [view, turn] of views.entries()) {
      ctx.save()
      ctx.translate((view + .5) * residentCell, frame * residentCell + 96)
      if (view >= 3 && view <= 5) ctx.scale(-1, 1)
      figure(sheet, race, turns[turn], frame)
      ctx.restore()
    }
  }
  return sheet.canvas
}
