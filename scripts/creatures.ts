import { blue, brass, fire, ink, ivory, leather, red, slag, steel, teal, violet, white, wine, type Model, type Point3 } from './model.ts'

export function mount({ stroke, chain, ball }: Model, beast: boolean, stride: number, lift: number) {
  const hide = beast ? slag : leather, cloth = beast ? wine : teal
  const head = beast ? 13 : 22
  for (const s of [-1, 1]) {
    for (const f of [-1, 1]) {
      const step = stride * s * f
      const x = f * 11
      const knee: Point3 = [x + step * 3 + f * 2, s * 3.6, 8 + Math.max(0, step * 3)]
      const hoof: Point3 = [x + step * 6, s * 4, 1.4 + Math.max(0, step * 4)]
      stroke([x, s * 3, 15 + lift], knee, 3.1, 1.8, hide)
      stroke(knee, hoof, 1.65, 1.35, beast ? red : ivory)
      stroke(hoof, [hoof[0] + 1.5, hoof[1], hoof[2]], 1.6, 1.45, beast ? ivory : ink)
    }
    const ear: Point3 = [16, s * 2.5, head + lift + 3]
    stroke(ear, [beast ? 7 : 15, s * 3.8, head + lift + 9], 2, .15, beast ? ivory : hide)
    ball([19, s * 4.1, head + lift + 1], 1.3, ink)
    ball([19.4, s * 4.9, head + lift + 1], .75, beast ? fire : white)
    chain(brass, .7, [16, s * 4.6, head + lift + 3], [20, s * 4.6, head + lift - 3], [23, s * 2, head + lift - 5])
    if (!beast) {
      chain(leather, .55, [21, s * 4, head + lift - 4], [11, s * 6, 19 + lift], [4, s * 4, 25 + lift])
      for (const col of [-6, 5]) {
        chain(brass, .58, [col - 2, s * 6.8, 16 + lift], [col, s * 7.4, 13 + lift], [col + 2, s * 6.8, 16 + lift])
      }
      chain(brass, .6, [16, s * 4.7, head + lift], [14, s * 4.5, head + lift - 4], [11, s * 5, 16 + lift])
      ball([16, s * 4.7, head + lift], 1, brass)
      for (let i = -10; i <= 8; i++) {
        const hem = 11 + Math.abs(i) * .32 + lift
        stroke([i, s * 4, 19 + lift], [i, s * 6.5, hem], 1, .9, i % 8 ? cloth : blue)
        ball([i, s * 6.5, hem], .95, brass)
      }
    }
  }
  stroke([-10, 0, 15 + lift], [10, 0, 16 + lift], 6.3, 6, hide)
  stroke([10, 0, 16 + lift], [16, 0, head + lift], 5.7, 4.6, hide)
  stroke([17, 0, head + lift], [23, 0, head + lift - 4], 4.7, 3, hide)
  ball([24, 0, head + lift - 4], 2.65, beast ? ink : ivory)
  for (let i = 0; i < 6; i++) {
    stroke([15 - i, 0, head + lift + 3 - i], [11 - i, 0, head + lift + 5 - i], 2, .6, beast ? red : ink)
  }
  if (beast) {
    for (let i = -12; i <= 9; i += 4) {
      stroke([i, 0, 20 + lift], [i - 7, 0, 28 + lift], 3, .25, slag)
      stroke([i + 1, 0, 21 + lift], [i - 6, 0, 28 + lift], 1, .1, fire)
    }
  }
  const tail: Point3 = [-21, stride * 3, 15 + lift]
  stroke([-13, 0, 17 + lift], tail, 1.5, 3, beast ? red : ink)
  stroke(tail, [-26, stride * 4, 7 + lift], 3, .25, beast ? fire : leather)
}

export function wings({ stroke, chain }: Model, demon: boolean, lift: number, beat: number) {
  for (const s of [-1, 1]) {
    const root: Point3 = [-4, s * 3, 20 + lift]
    const tip: Point3 = [-7, s * 24, 32 + lift + beat]
    for (let i = 0; i < 11; i++) {
      const t = i / 10
      const base: Point3 = [-4 - 3 * t, s * (4 + 14 * t), 19 + lift + (11 + beat) * t]
      const end: Point3 = [-10 + t * 3, s * (13 + t * 13), 9 + lift + t * (27 + beat) + (demon ? 2 * (i % 3) : 0)]
      stroke(base, end, 2.3, .2, demon ? i % 3 ? wine : slag : white)
      if (!demon) stroke(base, [end[0] + 2, end[1] * .85, end[2] + 1], 1.5, .15, white)
    }
    chain(demon ? slag : ivory, 1.6, root, [-3, s * 12, 29 + lift + beat], tip)
    if (demon) stroke(tip, [-4, s * 27, tip[2] - 4], 1.85, .15, ivory)
  }
}

export function monument({ ball, stroke, chain, ring }: Model, demon: boolean, stride: number, lift: number, attack: number) {
  for (const s of [-1, 1]) {
    const f = s * stride * 4, up = Math.max(0, s * stride * 4)
    stroke([0, 12 * s, 18 + lift], [f, 13 * s, 5 + up], 6, 5, demon ? slag : leather)
    for (let i = -1; i <= 1; i++) {
      stroke([f - 3, 13 * s + i * 4, 4 + up], [f + 7, 13 * s + i * 4, 4 + up], 4, 3, demon ? slag : steel)
    }
    if (!demon) {
      stroke([0, 14 * s, 9 + lift], [0, 10 * s, 43 + lift], 3.5, 3, leather)
      for (const h of [13, 32, 40]) ring([0, s * (15 - h / 8), h + lift], 3.7, 3.7, 1, steel)
      stroke([-1, 11 * s, 38 + lift], [-9, s * 20, 19 + lift], 3.4, .45, blue)
    }
  }
  if (demon) {
    const gap = 4 + attack * 3
    for (const s of [-1, 1]) {
      const h = 25 + s * (gap + 5) + lift
      stroke([0, -13, h], [0, 13, h], 8, 8, slag)
      for (let i = -4; i <= 4; i++) {
        const x = 10 - Math.abs(i)
        ball([x - 3, i * 4, h + 2 * s], 4, slag)
        stroke([x, i * 4, h - 2 * s], [x, i * 4, h - 9 * s], 2.5, .1, ivory)
        if (s > 0) stroke([0, i * 4, h + 5], [-8, i * 5, h + 14], 3, .2, ivory)
      }
    }
    stroke([0, -12, 25 + lift], [0, 12, 25 + lift], 6, 6, fire)
  } else {
    chain(leather, 4, [0, -18, 43 + lift], [0, 18, 43 + lift])
    for (const s of [-1, 1]) ring([0, s * 12, 45 + lift], 4, 3, 1.4, brass)
    const swing = 7 * attack + stride * 2
    stroke([0, 0, 40 + lift], [swing, 0, 19 + lift], 4, 9, brass)
    for (const h of [18, 20, 32]) ring([swing * (40 - h) / 22, 0, h + lift], h > 25 ? 5 : 10, h > 25 ? 5 : 10, 1.4, brass)
    ball([swing, 0, 15 + lift], 3, ink)
  }
}
