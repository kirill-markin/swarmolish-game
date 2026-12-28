import type { Race } from '../content/races.ts'
import { unit, type UnitId } from '../content/units.ts'
import { ink, light } from './masonry.ts'
import { idleGestures } from './idle.ts'
import { ash, brass, ember, leather, steel, teal, type Colors, type Joint, type Model } from './unit-projection.ts'

const linen = ['#645438', '#a99055', '#e7daa0'] as const
const green = ['#274b4f', '#417962', '#b6df94'] as const
const violet = ['#3d325e', '#79649a', '#d2afdf'] as const
const skin = ['#774b40', '#bf7f58', '#f7c68b'] as const
const bone = ['#7d514d', '#cc9d76', '#fff0bd'] as const

export type FootId = Exclude<UnitId, typeof unit.fast | typeof unit.flier | typeof unit.legendary | typeof unit.greatsword | typeof unit.greatswordVeteran | typeof unit.greatswordElite>
const uniforms = {
  [unit.worker]: [linen, ember], [unit.infantry]: [teal, ember], [unit.archer]: [green, violet],
  [unit.infantryVeteran]: [steel, ash], [unit.archerVeteran]: [green, ash],
  [unit.infantryElite]: [teal, ember], [unit.archerElite]: [steel, brass],
  [unit.medic]: [linen, violet], [unit.engineer]: [leather, ash],
} as const satisfies Record<FootId, readonly [Colors, Colors]>

function bow(m: Model, reach: number, side: number, height: number, span: number, drawn: boolean, color: Colors) {
  const grip: Joint = [reach, side, height]
  const string: Joint = [reach - (drawn ? 9 : 4), side, height]
  for (const sign of [-1, 1]) {
    const horn: Joint = [reach - 4, side + sign * 2, height + sign * span]
    m.beam(string, horn, 1, [color[0], light, light])
    m.beam(grip, [reach + 1, side + sign, height + sign * span * .55], 2, color)
    m.beam([reach + 1, side + sign, height + sign * span * .55], horn, 2, color)
  }
  if (drawn) m.beam(string, [reach + 4, side, height], 1, steel)
}

export function foot(m: Model, id: FootId, race: Race, height: number, frame: number) {
  const demon = race === 'demons', worker = id === unit.worker, imp = worker && demon
  const ranged = id === unit.archer || id === unit.archerVeteran || id === unit.archerElite
  const veteran = id === unit.infantryVeteran, elite = id === unit.infantryElite
  const armored = veteran || elite || id === unit.archerElite
  const engineer = id === unit.engineer, medic = id === unit.medic
  const width = imp ? 3 : height * (armored || engineer ? .20 : .16)
  const cloth = uniforms[id][Number(demon)]
  const metal = demon ? ash : steel
  const step = frame === 1 ? height * .13 : frame === 3 ? -height * .13 : 0
  const strike = frame === 6 ? 1 : frame === 7 ? .5 : 0
  const [look, lift] = idleGestures(frame)
  const lean = strike * 2 + Number(imp) * 2
  const glance = look * 2
  const headSide = -look * m.near
  const raise = lift * 3
  const hip = Math.round(height * .32) + Number(step !== 0), shoulder = Math.round(height * .61)
  const head = height - (imp ? 4 : 5)
  const near = m.near
  const hand: Joint = [4 + strike * 5 - lift, near * width, shoulder - 2 + raise + (frame === 5 && !ranged ? 3 : 0)]

  function leg(side: number) {
    const f = side * step
    const y = side * width * .58
    m.beam([lean, y, hip], [f * .7, y, 4], armored ? 4 : 3, cloth)
    m.beam([f - 1, y, 2], [f + 3, y, 2], armored ? 4 : 3, metal)
  }
  function gear(side: number) {
    const s = width * side
    if (!demon && (veteran || elite) && side === -1) {
      const w = elite ? 6 : 4
      const f = 6 + strike * 2, h = shoulder + 1 + raise
      const shield: Joint[] = [[f, s-w, h-2], [f, s-w, h-11], [f+1, s, h-14], [f, s+w, h-11], [f, s+w, h-2], [f+1, s, h]]
      m.plate(shield, ink, '#206675')
      m.beam([f, s-w, h-2], [f, s-w, h-11], 2, brass)
      m.volume([f+1, s, h-6], 2, 1, brass)
    }
    const hasWeapon = !demon && (veteran || elite) ? side === 1 : side === near || demon && elite
    if (hasWeapon && !ranged && !engineer && !medic && !imp) {
      const length = worker ? 9 : veteran || elite ? 11 : 7
      const grip: Joint = [hand[0], s, hand[2]]
      const tip: Joint = [hand[0] + length * (.4 + strike * .6), s + (demon ? 2 * side : 0), hand[2] + (strike ? 2 : frame === 5 ? 10 : 8)]
      const palette = demon ? ember : steel
      m.beam(grip, tip, veteran || elite || worker ? 2 : 3, worker || veteran || elite ? leather : palette)
      if (worker) {
        for (const tine of [-2, 2]) m.beam([tip[0]-1, s, tip[2]-2], [tip[0]+2, s+tine, tip[2]+2], 1, steel)
      } else if (demon && (veteran || elite)) {
        m.beam([tip[0], s-3, tip[2]+1], [tip[0], s+3, tip[2]+1], elite ? 5 : 6, palette)
      } else if (veteran || elite) {
        m.beam(tip, [tip[0]+3, s, tip[2]+3], elite ? 4 : 2, steel)
        if (elite) m.beam(tip, [tip[0]+3, s+2, tip[2]-3], 4, brass)
      } else {
        m.beam(grip, [hand[0]-2, s, hand[2]-2], 3, brass)
        if (demon) m.beam(tip, [tip[0]+3, s, tip[2]-1], 2, palette)
      }
    }
  }
  if (imp) m.beam([-1, 0, 4], [-7, -near * 2, 3], 2, ember)
  if (imp) m.beam([-7, -near * 2, 3], [-9, -near * 2, 9], 2, ember)
  if (ranged) {
    const pack = id === unit.archer ? 8 : id === unit.archerVeteran ? 13 : 17
    m.beam([-3, -near * width, shoulder-5], [-5, -near * width, shoulder+pack-7], id === unit.archerElite ? 5 : 3, demon ? bone : leather)
    for (const side of [-2, 0, 2]) m.beam([-5, -near * width + side, shoulder+pack-9], [-7, -near * width + side, shoulder+pack-4], 1, demon ? ember : brass)
  }
  leg(-near)
  if (m.sin <= 0) gear(-near)
  if (m.sin < 0 && !imp && (elite || id === unit.archerVeteran || id === unit.infantry)) {
    m.plate([[-3, -width, shoulder], [-3, width, shoulder], [-7-step, width, hip-2], [-9-step, -width, hip]], ink, cloth[0])
  }
  if (imp) m.volume([lean, 0, hip + 2], 3, 3, cloth)
  else {
    const front = m.sin >= 0 ? 2 : -2
    const facing: [Joint, Joint, Joint, Joint] = [[lean+front,-width,shoulder], [lean+front,width,shoulder],
      [lean+front,width*.65,hip], [lean+front,-width*.65,hip]]
    m.beam([lean-2, 0, hip], [lean-2, 0, shoulder], Math.round(width * 1.65), cloth)
    m.plate(facing, ink, cloth[1])
    m.plate([[lean+front,near*width,shoulder], [lean-front,near*width,shoulder],
      [lean-front,near*width*.65,hip], [lean+front,near*width*.65,hip]], ink, cloth[0])
    m.beam([lean+front,-width*.6,shoulder-1], [lean+front,width*.6,shoulder-1], 1, cloth)
  }
  m.beam([lean+1, -width * .75, hip+1], [lean+1, width * .75, hip+1], 2, leather)
  leg(near)
  m.volume([lean+glance, headSide, head-1], Math.round(width * .86), imp ? 3 : 4, imp ? ember : demon ? ash : cloth)
  if (!demon && (worker || veteran)) {
    m.beam([lean+glance, headSide-width-1, head], [lean+glance, headSide+width+1, head], 2, worker ? linen : steel)
  } else if (demon) {
    for (const sign of [-near, near]) {
      m.beam([lean+glance, headSide+sign * width * .7, head-1], [lean+glance-2, headSide+sign * width, head+(imp ? 5 : sign === near ? 4 : 2)], imp ? 2 : 3, imp ? ember : bone)
    }
  } else if (id === unit.infantry) {
    m.beam([lean+glance, headSide, head+3], [-5+glance, headSide, head+4], 2, teal)
  } else if (elite || ranged) {
    m.beam([lean+glance, headSide, head+3], [-3+glance, headSide, head+4], 2, elite ? brass : cloth)
  }
  if (m.sin > -.52) {
    const faceSide = m.sin > .6 ? 1.4 : m.near * 1.3
    m.volume([lean+glance+2, headSide, head-2], imp ? 1 : 2, 1, demon ? ember : skin)
    m.beam([lean+glance+2, headSide+faceSide, head-1], [lean+glance+3, headSide+faceSide, head-1], 1, demon ? ['#6b2037', '#ffce80', light] : ['#513143', '#493044', light])
  }
  if (!imp) m.beam([lean, near * width * .8, shoulder], hand, armored ? 4 : 3, armored ? metal : cloth)
  if (m.sin > 0) gear(-near)
  gear(near)
  if (imp && (strike || lift)) m.beam([lean, near * width, 5], [hand[0], near * width, 4 + raise], 2, ember)
  if (ranged) {
    const reach = 6 + (frame === 5 || frame === 6 ? 4 : 0), s = near * width * .65, h = shoulder-2+raise
    if (id === unit.archerElite) {
      m.beam([-3, s, h], [reach+5, s, h], 4, demon ? brass : leather)
      m.beam([reach, s-6, h], [reach, s+6, h], 2, demon ? brass : steel)
      if (demon) m.volume([3, s, h+1], 4, 5, ember)
      else m.beam([reach+4, s-2, h], [reach+4, s+2, h], 2, steel)
    } else {
      bow(m, reach, s, h, id === unit.archer ? 6 : 11, frame === 5, demon ? bone : brass)
    }
  }
  if (medic) {
    const h = shoulder + 3 + strike * 5 + raise
    const s = near * (width + 2)
    m.beam([4, s, 5], [5, s, h], 2, demon ? bone : leather)
    m.beam([5, s, h], [9, s, h-1], 2, demon ? ash : brass)
    m.volume([9, s, h-4], 2, 2, demon ? ember : ['#22656d', '#53b5a3', '#deffc6'])
    if (demon) {
      m.beam([1, -s, hip+2], [8, -s, hip+3], 2, violet)
      m.beam([0, s, hip+4], [6, s+near*2, hip+2], 2, violet)
      m.beam([6, s+near*2, hip+2], [1, s+near*3, hip-2], 1, ember)
    }
    else m.volume([-3, s, hip+1], 3, 2, leather)
  }
  if (engineer) {
    const h = hip+2+raise, f = 8+strike*5-lift, s = near*width
    m.beam([-5, s, h-4], [f, s, h-4], 4, leather)
    m.beam([-4, s, h+2], [f, s, h+2], 4, demon ? ash : brass)
    for (const offset of [1, 4, 7]) m.beam([f-offset, s-2, h], [f-offset, s+2, h+4], 2, metal)
    m.beam([f, s, h+2], [f+7, s, h+1], 3, demon ? ember : steel)
    if (demon) {
      m.beam([-4,-s,h], [-12,-s,h-3], 3, ash)
      m.beam([-12,-s,h-3], [-16,-s,h+2], 2, ember)
    }
  }
}
