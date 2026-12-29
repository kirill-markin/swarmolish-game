import type { Race } from '../src/content/races.ts'
import type { UnitArt } from '../src/content/units.ts'
import { idleGestures } from '../src/rendering/idle.ts'
import { mount, wings, monument } from './creatures.ts'
import { blue, brass, fire, ink, ivory, leaf, leather, red, skin, slag, steel, teal, violet, white, wine, type Model, type Point3 } from './model.ts'

function weapon(model: Model, art: UnitArt, demon: boolean, grip: Point3, attack: number, lift: number) {
  const { stroke, chain, ball, ring } = model
  const [x, y, z] = grip
  const metal = demon ? slag : steel
  const wood = demon ? wine : leather
  const top: Point3 = [x + 3 + attack * 4, y, z + 15 - attack * 5 + lift]
  if (art === 'worker') {
    if (!demon) {
      chain(leather, .85, [x - 3, y, z - 10], top)
      for (const s of [-1, 1]) chain(steel, .7, top, [top[0], y + s * 2, top[2]], [top[0] + 1, y + s * 2, top[2] + 5])
    } else for (const s of [-1, 0, 1]) stroke(grip, [x + 4, y + s * 2, z - 3], 1, .15, ivory)
  } else if (art === 'archerElite' || art === 'archerVeteran' && demon) {
    chain(wood, 1.7, [x - 6, y, z], [x + 7, y, z + 1])
    for (const s of [-1, 1]) {
      chain(metal, 1, [x + 5, y, z + 1], [x + 4, y + s * 6, z + 2], [x + 1, y + s * 10, z + 1])
      chain(ivory, .33, [x + 1, y + s * 10, z + 1], [x - 4, y, z + 2])
    }
    stroke([x, y, z + 2], [x + 8, y, z + 2], 1, .1, demon ? fire : steel)
  } else if (art.startsWith('archer') || art === 'flier') {
    const length = art === 'archerVeteran' ? 16 : 12
    for (const s of [-1, 1]) {
      const end: Point3 = [x - 5, y - s * 3, z + s * length]
      chain(demon ? ivory : brass, .85, grip, [x - 1, y - s, z + s * length * .56], end)
      chain(ivory, .32, end, [x - 7 + attack * 4, y, z])
    }
    stroke([x - 7, y, z + 1], [x + 5, y, z + 1], .75, .2, metal)
  } else if (art === 'medic') {
    chain(wood, 1, [x - 2, y, 2], top, [top[0] + 4, y, top[2] + 1], [top[0] + 5, y, top[2] - 3])
    ball([top[0] + 5, y, top[2] - 5], 2.7, demon ? teal : fire)
    for (const dz of [3, 7]) ring([top[0] + 5, y, top[2] - dz], 2, 2, .65, brass)
  } else if (art === 'engineer') {
    stroke([x - 6, y, z], [x + 9, y, z], 3.2, 3.2, wood)
    stroke([x + 6, y, z], [x + 12, y, z], 4, .2, metal)
    for (let i = 0; i < 6; i++) chain(brass, .7, [x - 4 + 2 * i, y + 3, z - 1], [x - 3 + 2 * i, y, z + 3])
  } else if (art === 'fast') {
    const tip: Point3 = [x + 19, y, z + 11 - attack * 10]
    chain(leather, 1, [x - 8, y, z - 4], tip)
    stroke(tip, [tip[0] + 5, y, tip[2] + 2], 1.7, .1, steel)
    stroke([tip[0] - 1, y, tip[2]], [tip[0] - 12, y + 2, tip[2] + 4], 1.8, .2, teal)
  } else if (art === 'infantryVeteran' || art === 'infantryElite') {
    chain(wood, 1, [x - 3, y, 2], top)
    if (!demon && art === 'infantryVeteran') stroke(top, [top[0] + 1, y, top[2] + 6], 1.85, .1, steel)
    else {
      stroke([top[0] - 2, y, top[2]], [top[0] + 3, y, top[2]], 2, 3, metal)
      chain(demon ? fire : white, 1, [top[0] + 5, y, top[2] - 3], [top[0] + 5, y, top[2] + 3])
    }
  } else {
    const great = art === 'eliteGuard' || art === 'veteranGuard'
    const length = great ? 20 : 13
    const a = .39 + attack * 1.05 + lift * .06
    const at = (l: number, edge: number): Point3 => [x + l * Math.sin(a) - edge * Math.cos(a), y, z + l * Math.cos(a) + edge * Math.sin(a)]
    chain(brass, 1.15, at(2, -4), at(2, 4))
    ball(at(-3, 0), 1.5, brass)
    const blade = demon ? fire : white
    const w = great ? 2.35 : 1.65
    stroke(at(3, 0), at(length - 4, 0), w, w, blade)
    stroke(at(length - 4, 0), at(length, 0), w, .15, blade)
    for (const sign of [-1, 1]) {
      chain(demon ? brass : white, .45, at(4, sign * w), at(length - 4, sign * w), at(length, 0))
    }
    ball(at(2, 0), 1.2, demon ? red : teal)
  }
}

export function paintPose(model: Model, race: Race, art: UnitArt, frame: number) {
  const { stroke, chain, ball, ring } = model
  const demon = race === 'demons'
  const [look, lift] = idleGestures(frame)
  const stride = frame === 1 ? 1 : frame === 3 ? -1 : 0
  const attack = frame === 4 ? -.35 : frame === 5 ? -.7 : frame === 6 ? 1 : frame === 7 ? .5 : 0
  const bob = Number(frame === 2) + .5 * lift
  if (art === 'legendary') return monument(model, demon, stride, bob, attack)
  const mounted = art === 'fast' || art === 'veteranGuard' && !demon
  if (mounted) mount(model, demon, stride, bob)
  if (demon && art === 'fast') return
  const worker = art === 'worker', bow = art.startsWith('archer')
  const angel = !demon && art === 'eliteGuard'
  const armored = art.endsWith('Guard')
  const medic = art === 'medic'
  const brute = demon && !bow && !worker && !medic
  const metal = demon ? slag : steel
  const cloth = demon ? bow ? violet : wine : worker || medic ? ivory : bow ? leaf : mounted ? teal : blue
  const face = demon ? bow || medic ? ink : art === 'veteranGuard' ? violet : red : skin
  const trim = demon ? fire : brass
  const z = bob + (mounted ? 12 : 0)
  const lean = attack * 2 + (demon ? 1.6 : 0)
  const span = brute || armored ? 6 : 4.7
  if (angel || art === 'flier' && demon) wings(model, demon, z, stride * 3 + attack * 2)
  if (art === 'flier' && !demon) {
    for (const s of [-1, 1]) {
      for (let i = 0; i <= 20; i++) {
        const h = 37 - i * .4 + stride
        stroke([-15 + i * .65, s * i, h], [10 - i * .6, s * i, h], 1, 1, i % 10 ? ivory : teal)
      }
      chain(leather, .65, [0, s * 20, 29 + stride], [4, s * 7, 16])
      chain(teal, .85, [-11, s * 6, 37 + stride], [-21, s * 7, 28], [-24, s * 11, 23 + stride])
    }
  }
  if (worker && demon || art === 'engineer' && demon) {
    chain(red, 1.15, [-3, 0, 11], [-12, 0, 8], [-16, stride, 14], [-15, 2, 20], [-11, 3, 22])
    stroke([-12, 3, 23], [-8, 3, 20], 2, .15, red)
  }
  if (armored || !worker && !medic && !mounted && art !== 'engineer') {
    for (let i = -7; i <= 7; i++) {
      const hem = 6 + z + Math.abs(i) * .35 + (i % 3) * .4
      stroke([lean - 3, i * .63, z + 20], [-8 - stride, i, hem], 1.4, .9, demon ? wine : angel ? blue : bow ? leaf : red)
      if (armored) ball([-8 - stride, i, hem], .85, brass)
    }
  }
  for (const s of [-1, 1]) {
    const step = mounted ? 2 : s * stride * 4
    const foot: Point3 = [step, s * (mounted ? 7 : 3.7), mounted ? 12 + bob : 1.6 + Math.max(0, step * .7)]
    const knee: Point3 = [step * .65 + 1.5, s * (mounted ? 7 : 3), z + 6]
    stroke([0, s * 2, z + 11], knee, 2.6, 2, ink)
    stroke(knee, foot, 2.25, 1.55, armored ? metal : leather)
    ball(knee, 2.35, armored ? brass : leather)
    stroke(foot, [foot[0] + 2, foot[1], foot[2]], 1.75, 1.5, armored ? metal : ink)
  }
  stroke([0, 0, z + 10], [lean, 0, z + 18], 5.2, span, cloth)
  ball([lean + 1, 0, z + 17], span, armored || brute ? metal : cloth)
  ring([0, 0, z + 12], 5.3, 5.4, 1.2, leather)
  ball([5.6, 0, z + 12], 1.55, trim)
  ring([lean, 0, z + 21], 4.6, 4.8, 1.2, armored ? brass : demon ? wine : blue)
  if (bow) for (let i = 0; i < 4; i++) {
    stroke([-5, -2, z + 12], [-9 - i, -3 + i * 2, z + 25 + i % 2], 1.4, .35, demon ? ivory : leather)
  }
  for (const s of [-1, 1]) {
    const shoulder: Point3 = [lean, s * span, z + 18]
    const hand: Point3 = [lean + (s > 0 ? 6 + attack * 4 : 4 - stride * 3), s * (mounted ? 7 : span + 1), z + 13 + (s > 0 ? lift + attack * 2 : 0)]
    const elbow: Point3 = [lean, s * (span + 1), z + 14]
    chain(worker || medic ? cloth : metal, 2.2, shoulder, elbow, hand)
    ball(shoulder, brute || armored ? 4 : 2.9, worker || bow || medic ? cloth : metal)
    if (brute || armored) {
      ring(shoulder, 3.8, 3.8, .75, trim)
      if (demon) stroke(shoulder, [-2, s * 10, z + 24], 2.1, .2, ivory)
    }
    ball(hand, 2.15, armored ? steel : demon ? red : skin)
    if (s > 0 || demon && art === 'infantryElite') weapon(model, art, demon, hand, attack, lift)
    else if (!demon && (art === 'infantryVeteran' || art === 'infantryElite')) {
      for (let i = -4; i <= 4; i++) {
        const bottom: Point3 = [8, i - 6, z + 4 + Math.abs(i) * .6]
        stroke(bottom, [9, i - 6, z + 21], 1.2, 1, Math.abs(i) === 4 ? brass : art === 'infantryElite' ? teal : blue)
        ball(bottom, 1.1, brass)
      }
      chain(ivory, .8, [10, -9, z + 16], [10, -6, z + 13], [10, -3, z + 16])
    } else if (medic) ball(hand, 3.4, demon ? teal : leather)
  }
  const h = z + 25, f = lean + 1.6, offset = look * 1.25
  ball([f, 0, h], 5.95, face)
  ball([f + 3, offset, h - 1], 4.2, face)
  const hat = worker ? brass : bow ? leaf : medic ? ivory : steel
  if (demon) {
    ball([f - 1, 0, h + 1], 6.35, bow || medic ? violet : brute ? slag : red)
    for (const s of [-1, 1]) {
      const bend: Point3 = [f - 2, s * (armored ? 9 : 6), h + 6]
      stroke([f, s * 4, h + 3], bend, 2, 1.5, ivory)
      stroke(bend, [f + 1, s * 5, h + 9], 1.5, .15, ivory)
      if (worker) stroke([f - 1, s * 4, h], [f - 7, s * 11, h + 6], 3, .15, red)
    }
    if (art === 'archerElite' || art === 'infantryElite') {
      ring([f, 0, h + 4], 5, 5, 1.1, brass)
      for (let i = -2; i <= 2; i++) stroke([f, i, h + 4], [f - i, i, h + 9 - Math.abs(i)], 1.6, .2, fire)
    }
  } else {
    ball([f - 1, 0, h + 2.5], 6.2, hat)
    ring([f, 0, h + 3.2], worker ? 8 : 6.25, worker ? 8 : 6.25, 1, hat)
    ring([f - .65, 0, h + 3], 5.9, 5.9, .8, worker ? blue : brass)
    if (art === 'veteranGuard' || art === 'infantryElite') {
      chain(steel, .75, [f - 6, 0, h + 4], [f - 2, 0, h + 8.5], [f + 3, 0, h + 7.5], [f + 6, 0, h + 4])
      for (const s of [-1, 1]) {
        ball([f, s * 6, h + .5], 1.95, steel)
        ball([f, s * 7.75, h + .5], .75, brass)
      }
    }
    if (angel) {
      ring([f, 0, h + 10], 6.5, 6.5, .72, brass)
      for (let i = 0; i < 8; i++) {
        const a = Math.PI * i / 4
        stroke([f + 5 * Math.cos(a), 5 * Math.sin(a), h + 3], [f + 5 * Math.cos(a), 5 * Math.sin(a), h + 8], 1.5, .15, brass)
      }
    } else if (bow || medic) {
      stroke([f, 0, h + 5], [f - 10, 0, h + 7], 4.2, .35, hat)
      if (medic) {
        chain(leaf, .75, [f + 2, -2, h + 8], [f + 2, 2, h + 8])
        chain(leaf, .75, [f, 0, h + 8.5], [f + 4, 0, h + 7])
      }
    } else if (mounted || art === 'infantry' || art === 'infantryElite') {
      const plume = art === 'veteranGuard' ? red : art === 'infantry' ? teal : brass
      const peak: Point3 = [f - 6, 0, h + 10]
      stroke([f, 0, h + 7], peak, 1.5, 2.7, plume)
      stroke(peak, [f - 13, stride * 2, h + 4], 2.7, .65, plume)
    }
  }
  for (const s of [-1, 1]) {
    const eye: Point3 = [f + 6.15, offset + s * 2.35, h + .55]
    ball(eye, 1.48, ink)
    ball([eye[0] + 1, eye[1], h + 1], .64, demon ? fire : white)
    if (demon) stroke([f + 6.25, offset + s * 1.5, h + .7], [f + 5.4, offset + s * 4.5, h + 2.4], .95, .65, wine)
  }
  if (worker && !demon) {
    chain(blue, .7, [lean + 4, -3, z + 20], [lean + 6, 0, z + 16], [lean + 4, 3, z + 20])
    for (const s of [-1, 1]) ball([4, s * 5, z + 12], 1.5, leather)
  }
  if (demon) {
    for (const s of [-1, 1]) stroke([f + 6.7, offset + s * 2, h - 2], [f + 6.8, offset + s * 2, h - 4], .65, .12, ivory)
  }
  if (armored) {
    for (const s of [-1, 1]) chain(trim, .55, [lean + 4, s * 4.5, z + 19], [lean + 7, 0, z + 16], [lean + 5.5, 0, z + 14])
    ball([lean + 7, 0, z + 17], 1.25, demon ? fire : teal)
    for (const s of [-1, 1]) {
      chain(trim, .6, [lean, s * (span + 3.4), z + 16], [lean + 2.5, s * (span + 2.5), z + 16], [lean + 3.5, s * span, z + 16])
      ball([lean + 2.7, s * (span + 3), z + 18], .75, brass)
    }
  }
  if (armored && !angel && !demon) {
    stroke([f + 5, -3, h - 2], [f + 5, 3, h - 2], 2.7, 2.7, steel)
    for (let i = -1; i <= 1; i++) chain(ink, .36, [f + 7.6, i * 1.5, h - 1], [f + 7.6, i * 1.5, h - 3])
  }
}
