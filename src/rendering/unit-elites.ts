import { idleGestures } from './idle.ts'
import { ink } from './masonry.ts'
import { ash, brass, ember, leather, steel, teal, type Colors, type Joint, type Model } from './unit-projection.ts'

const barding = ['#243f59', '#507a91', '#b8e4de'] as const
const ivory = ['#746f9c', '#d2dfe9', '#fffdeb'] as const
const obsidian = ['#332534', '#715060', '#ab777b'] as const

export function knight(m: Model, frame: number) {
  const stride = [0, 7, 0, -7][frame] ?? 0
  const [look, lift] = idleGestures(frame)
  const lunge = frame === 6 ? 5 : frame === 7 ? 3 : frame === 5 ? -3 : 0
  const bob = Math.abs(stride) / 4
  const side = m.near
  function legs(s: number) {
    for (const f of [-1, 1]) {
      const shoulder = f * 15, knee = shoulder + f * s * stride, hoof = knee + stride * s / 2 + lunge
      m.beam([shoulder, s * 6, 21], [knee, s * 7, 10 + bob], 6, leather)
      m.beam([knee, s * 7, 10 + bob], [hoof, s * 7, 2 + Math.max(0, -f * s * stride / 2)], 4, steel)
    }
  }
  legs(-side)
  m.beam([-17, 0, 20], [-31, side * (stride / 2 + lift * 4), 12], 5, leather)
  m.beam([-17, 0, 22 + bob], [15, 0, 24 + bob], 17, leather)
  m.beam([11, 0, 24], [23 + lunge, -side * look * 2, 35 + look], 10, leather)
  m.beam([21, 0, 34 + look], [30 + lunge, -side * look * 2, 30 + look], 9, steel)
  m.beam([22, 0, 37 + look], [18, 0, 43 + look], 4, brass)
  legs(side)
  m.plate([[-18, side * 8, 24], [17, side * 8, 26], [13, side * 9, 14], [-15, side * 10, 12]], ink, barding[1])
  m.beam([-15, side * 9, 15], [12, side * 9, 16], 2, brass)
  m.beam([-4, side * 8, 29], [1 + lunge, side * 11, 18], 6, steel)
  m.beam([-4, 0, 30 + bob], [1 + lunge, 0, 45 + bob], 13, steel)
  m.volume([2 + lunge, -side * look, 51 + bob], 6, 6, steel)
  m.beam([-3 + lunge, 0, 54 + bob], [-11 + lunge, 0, 58 + bob], 3, teal)
  m.beam([4 + lunge, -side * 6, 43], [18, -side * 4, 33], 4, brass)
  const hand: Joint = [9 + lunge, side * 9, frame === 5 ? 49 : 42 + lift]
  const tip: Joint = frame === 5 ? [-20, side * 13, 57]
    : frame === 6 ? [49, side * 11, 24] : frame === 7 ? [30, side * 26, 22] : [21, side * 14, 53 + lift]
  m.beam([1 + lunge, side * 5, 44], hand, 5, steel)
  m.beam(hand, tip, 4, frame === 6 ? ivory : steel)
  m.beam([hand[0], hand[1] - 4, hand[2]], [hand[0], hand[1] + 4, hand[2]], 3, brass)
}

export function archangel(m: Model, frame: number) {
  const flex = [0, 4, 1, -3, 5, 8, -5, -2, 3, 5, -1, -3][frame]
  const [look, lift] = idleGestures(frame)
  const thrust = frame === 6 ? 9 : frame === 7 ? 5 : frame === 5 ? -4 : 0
  const rise = frame === 5 ? 3 : 0
  function wing(side: number) {
    const root: Joint = [-5, side * 5, 36 + rise]
    const bend: Joint = [-9, side * 21, 45 + flex]
    const tip: Joint = [-20, side * 43, 40 + flex]
    m.plate([root, bend, tip, [-28, side * 29, 22 + flex], [-18, side * 9, 24]], ink, ivory[1])
    for (let feather = 4; feather >= 0; feather--) {
      const span = 12 + feather * 5, sweep = 17 + feather * 3, height = 15 + feather * 3 + flex
      m.plate([[-9, side * span, 37 + flex], [-sweep, side * (span + 8), height + 5],
        [-sweep - 3, side * (span + 4), height], [-14, side * (span - 4), 29 + flex]], ink, feather % 2 ? '#f5f2df' : ivory[1])
    }
    m.beam(root, bend, 3, ivory)
    m.beam(bend, tip, 2, ivory)
  }
  wing(-m.near)
  for (const side of [-m.near, m.near]) {
    m.beam([thrust - 3, side * 4, 21 + rise], [-3 - thrust / 2, side * 5, 4 + rise], 5, ivory)
    m.beam([-3 - thrust / 2, side * 5, 4 + rise], [2 - thrust / 2, side * 5, 2 + rise], 4, brass)
  }
  m.plate([[thrust, -7, 33 + rise], [thrust, 7, 33 + rise], [-9, 9, 12 + rise], [-9, -9, 12 + rise]], ink, '#e2e8e7')
  m.beam([thrust - 2, 0, 22 + rise], [thrust + 2, 0, 38 + rise], 14, ivory)
  m.beam([thrust + 1, -7, 35 + rise], [thrust + 1, 7, 35 + rise], 4, brass)
  m.volume([thrust + 2, -m.near * look, 46 + rise], 5, 6, brass)
  for (const side of [-1, 1]) {
    m.beam([thrust - 5, side * 5, 54 + rise], [thrust + 5, side * 5, 54 + rise], 2, brass)
  }
  m.beam([thrust - 5, -4, 54 + rise], [thrust - 5, 4, 54 + rise], 2, brass)
  m.beam([thrust + 5, -4, 54 + rise], [thrust + 5, 4, 54 + rise], 2, brass)
  wing(m.near)
  const hand: Joint = [thrust + 10, m.near * 10, 33 + rise + lift]
  const tip: Joint = frame === 5 ? [5, hand[1], 57] : frame === 6 ? [45, hand[1], 11]
    : [29, hand[1], 25 + lift]
  m.beam([thrust + 2, m.near * 5, 36 + rise], hand, 5, brass)
  m.beam(hand, tip, frame === 6 ? 4 : 3, ivory)
  m.beam([hand[0], hand[1] - 4, hand[2]], [hand[0], hand[1] + 4, hand[2]], 3, brass)
}

function horn(m: Model, root: Joint, side: number, length: number, colors: Colors) {
  const [f, s, h] = root
  const bend: Joint = [f + 2, s + side * length / 2, h + length / 2]
  m.beam(root, bend, 6, colors)
  m.beam(bend, [f + length / 2, s + side * length, h + length], 3, brass)
}

export function hellguard(m: Model, frame: number) {
  const stride = [0, 6, 0, -6][frame] ?? 0
  const [look, lift] = idleGestures(frame)
  const lean = frame === 6 ? 8 : frame === 5 ? -4 : 0
  function arm(side: number) {
    const shoulder: Joint = [lean - 2, side * 14, 32]
    const hand: Joint = [lean + 10, side * 20, side === m.near && frame === 5 ? 44 : 20 + lift * 2]
    m.beam(shoulder, hand, 10, obsidian)
    m.volume(shoulder, 11, 9, obsidian)
    horn(m, [lean - 5, side * 17, 37], side, 11, ember)
    if (side !== m.near) return
    const edge: Joint = frame === 5 ? [-15, side * 22, 52] : frame === 6 ? [40, side * 20, 17] : [29, side * 22, 30]
    m.beam(hand, edge, 6, ember)
    m.plate([hand, [edge[0] - 7, edge[1], edge[2] + 11], [edge[0] + 5, edge[1], edge[2] + 8], edge], ink, '#ff943e')
  }
  for (const side of [-m.near, m.near]) {
    m.beam([lean - 2, side * 8, 21], [side * stride, side * 10, 8], 9, obsidian)
    m.beam([side * stride, side * 10, 8], [side * stride + 7, side * 10, 3], 8, steel)
  }
  arm(-m.near)
  m.beam([lean - 3, 0, 20], [lean, 0, 34], 25, obsidian)
  m.beam([lean + 6, -6, 32], [lean + 6, 6, 32], 3, ember)
  m.volume([lean + 5, -m.near * look * 2, 44], 9, 8, ash)
  m.beam([lean + 12, -5, 44], [lean + 12, 5, 44], 2, ember)
  arm(m.near)
}

export function sovereign(m: Model, frame: number) {
  const stride = [0, 6, 0, -6][frame] ?? 0
  const [look, lift] = idleGestures(frame)
  const reach = frame === 5 ? -4 : frame === 6 ? 14 : frame === 7 ? 7 : 0
  function legs(side: number) {
    for (const f of [-1, 1]) {
      const shoulder = f * 14
      const claw = shoulder + side * f * stride + (f > 0 ? reach : 0)
      m.beam([shoulder, side * 10, 22], [shoulder - 4, side * 16, 11], 11, obsidian)
      m.beam([shoulder - 4, side * 16, 11], [claw, side * 17, 4], 9, obsidian)
      m.beam([claw, side * 17, 4], [claw + 7, side * 18, 3], 5, brass)
    }
  }
  legs(-m.near)
  m.beam([-17, 0, 20], [-35, -m.near * (5 + lift * 2), 8], 8, obsidian)
  m.beam([-18, 0, 22], [14, 0, 25], 25, obsidian)
  for (let f = -18; f <= 12; f += 7) m.beam([f, 0, 29], [f - 6, 0, 36 + lift], 5, ember)
  legs(m.near)
  const head: Joint = [17 + reach / 2, -m.near * look * 2, frame === 5 ? 37 : 26]
  for (const side of [-m.near, m.near]) {
    horn(m, [head[0], head[1] + side * 7, head[2] + 1], side, 12, obsidian)
    m.beam([head[0] + 3, head[1] + side * 7, head[2] - 6], [head[0] + 15, head[1] + side * 12, head[2] - 10], 5, brass)
  }
  m.beam(head, [head[0] + 12, head[1], head[2] - 8], 14, ash)
  m.beam([head[0] + 9, head[1] - 7, head[2] - 3], [head[0] + 9, head[1] + 7, head[2] - 3], 2, ember)
}
