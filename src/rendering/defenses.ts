import type { StagingView } from './frame.ts'
import { bolt } from '../content/battle-rules.ts'
import { direction } from '../facing.ts'
import { citySections, perimeterGeometry, type CitySection } from '../city-wall.ts'
import { diagonalStep, fortGeometry } from '../fort.ts'
import { materialFor, type MaterialRecipe } from '../content/materials.ts'
import { fortMaterial, projection, type BuildingCondition, type GameSnapshot, type Level } from '../world.ts'
import { cityGate, cityTile, gatePanel, parapetTile } from './city-art.ts'
import { fortArt, fortPoses, fortTile } from './fort-art.ts'
import { gateHeight, legacySideBase, rampartFrames, rubble, sideBase, straightTile, wallBase, wallTile } from './rampart.ts'
import { defenseShadows, type Shadow } from './shadows.ts'
import { standFrame } from './troop.ts'
import { unitFrame } from './unit-sheet.ts'

type Layout = Pick<Level, 'race' | 'buildings' | 'fort' | 'cityWall'>
type Sprite = (index: number, x: number, y: number, u: number, v: number, w: number, h: number, depth?: number, slope?: number) => void
type Cast = (x: number, y: number, shadow: Shadow) => void

// Keep the weight-bearing boot of the shooting pose on the narrow side decks.
// World pixels by atlas view, clockwise from east.
const firingInset = [4.5, -3.5, 0, 3.5, -4.5, -3.5, 0, 3.5]

// Ground offsets follow each local face, including recessed runs. Straight
// bevels inherit the preceding side. Keep the horizontal sentry clear on the right.
const diagonalTowers = { ne: [8, -8], se: [8, 8], sw: [-8, 8], nw: [-8, -8] }
const straightTowers = { ne: [10, 0], se: [-10, 12], sw: [-10, 0], nw: [-10, -12] }

function wallTower({ side, straight }: CitySection, material: MaterialRecipe) {
  const [dx, dy] = (straight ? straightTowers : diagonalTowers)[side]
  const kind = dx > 0 ? 5 : 4
  return {
    dx, dy: dy * projection,
    frames: [0, 1, 2].map(stage => cityTile(material, kind, stage)),
    shadow: defenseShadows[material].city[kind],
  }
}

// The same indices as the simulation: keep walls, keep gate, then clockwise city slots.
export function createDefenses(level: Layout) {
  const { fort, cityWall, race } = level
  const keepCount = fort ? fort.walls.length + 1 : 0
  const wall = fort && materialFor(fortMaterial(race, fort, 'rampart')).art
  const entry = fort && materialFor(fortMaterial(race, fort, 'gate')).art
  const pieces = fort && wall && entry ? fortArt(fort, level.buildings[fort.keep], wall, entry).map(piece => {
    if (!cityWall?.bastion || piece.kind >= 4) return piece
    const kind = piece.kind + 4
    return { ...piece, kind, frames: fortPoses(wall, kind) }
  }) : []
  const shutter = cityWall?.bastion && entry && fort
    ? fortPoses(entry, Number(fort.gate.x > level.buildings[fort.keep].x)) : undefined
  const city = cityWall ? citySections(cityWall).map(section => {
    const material = materialFor(section.material).art
    const { vertical, side, post, gate } = section
    const direction = Number(vertical)
    const reverse = side === 'ne' || side === 'nw'
    const tower = post && !gate && !section.archer ? wallTower(section, material) : undefined
    const kind = direction + (gate ? cityGate : Number(reverse) * 2 + (section.archer ? 4 : 0))
    const frames = fortPoses(gate ? 'wood' : material, section.archer ? kind : direction)
    if (!section.archer) for (let i = 0; i < 3; i++) frames[i] = cityTile(material, kind, i)
    const closed = gate && [0, 1, 2].map(i => cityTile(material, kind + 2, i))
    const parapet = cityWall.bastion && section.straight && post && !vertical && !reverse
    return { ...section, frames, closed, kind, reverse, parapet, tower, shadows: defenseShadows[material] }
  }) : []
  const geometry = fortGeometry(fort)
  const keepSlope = geometry.diagonal ? geometry.stepY / diagonalStep : 0
  const citySlope = perimeterGeometry(cityWall).stepY / diagonalStep
  const cityBase = cityWall?.profile === 3 ? sideBase : legacySideBase
  const count = keepCount + city.length
  const sentries = cityWall?.bastion ? city.filter(w => w.straight && w.post) : []
  const breaches: number[] = []
  let session: number | undefined
  const bars: number[] = []

  // Straight spans lack the built-in archers of the diagonal rampart sprites.
  function drawSentries(view: StagingView, now: GameSnapshot, body: (x: number, feet: number, elevation: number, facing: number, frame: number) => void) {
    for (const post of sentries) {
      if (!now.cityWall!.hp[post.index]) continue
      const x = Math.round(view.cx + post.x), y = view.cy + post.y * projection
      if (!view.uncropped && (x + 20 < 0 || x - 20 > view.w || y < 0 || y - 48 > view.h)) continue
      const shot = now.bolts.find(b => b.x === post.x && b.y === post.y)
      const aim = shot ? Math.atan2(shot.toY - post.y, shot.toX - post.x)
        : post.vertical ? (post.x < cityWall!.center.x ? Math.PI : 0)
        : (post.y < cityWall!.center.y ? -Math.PI / 2 : Math.PI / 2)
      const age = shot ? now.tick + bolt.flightTicks - shot.impact : Infinity
      const facing = direction(aim), frame = age < 3 ? 6 : age < 7 ? 7 : standFrame
      let inset = post.vertical ? (post.reverse ? -2.5 : 2.5) : post.parapet ? 6 : 0
      if (post.vertical && frame !== standFrame) {
        const tile = unitFrame('archer', facing, frame)
        inset += firingInset[(tile.u - unitFrame('archer', 0, 0).u) / tile.width]
      }
      const depth = y + (post.vertical ? cityBase : wallBase) + (post.parapet ? -.5 : .5)
      const deck = Math.round(y) - (!post.vertical && post.reverse ? 3.5 : 12)
      body(x + inset, depth, depth - deck, facing, frame)
    }
  }

  function draw(view: StagingView | undefined, state: BuildingCondition | 'captured' | undefined, time: number, reduced: boolean, cast: Cast, sprite: Sprite) {
    const captured = state === 'captured'
    const now = captured ? undefined : state
    const cx = view?.cx ?? 0, cy = view?.cy ?? 0
    const fresh = session !== now?.sessionId
    session = now?.sessionId
    bars.length = 0
    function pose(index: number, hp: number, max: number, x: number, bottom: number | undefined) {
      if (hp > 0) {
        breaches[index] = Infinity
        if (hp < max && bottom !== undefined) bars.push(x, bottom, hp / max)
        return Math.min(2, Math.floor(3 * (1 - hp / max)))
      }
      if (fresh) breaches[index] = -Infinity
      else if (breaches[index] === Infinity) breaches[index] = time
      return reduced ? rubble : Math.min(rubble, 3 + Math.floor((time - breaches[index]) / 90))
    }
    function panel(index: number, x: number, base: number, slope: number, stage: number) {
      const { u, v } = shutter ? shutter[stage] : gatePanel(slope, stage)
      sprite(index, x - 32, Math.round(base) - 48, u, v, fortTile, fortTile, base + wallBase, slope * keepSlope)
    }
    if (fort && wall && entry) {
      const gate = now?.keepGate
      const gateLife = captured ? 0 : gate?.hp ?? (now?.hp[fort.keep] === 0 ? 0 : 1)
      const wallLife = (index: number) => captured ? 0 : now?.wallHp[index] ?? fort.maxHp
      const gateMax = gate?.maxHp ?? 1
      if (pieces.length) {
        for (const piece of pieces) {
          const { kind, index, frames } = piece
          const base = cy + piece.y * projection
          const x = Math.round(cx + piece.x), y = Math.round(base)
          const door = kind >= 9, corner = kind === 8
          const direction = door ? kind - 9 : kind % 2
          const slope = corner ? 0 : direction ? -1 : 1
          const hp = door ? gateLife : wallLife(index)
          const stage = pose(index, hp, door ? gateMax : fort.maxHp, x, corner ? undefined : y - (door ? 48 : 37))
          if (hp) {
            const shadows = defenseShadows[door ? entry : wall]
            cast(x, y, door && gate?.open === false ? shadows.doors[direction] : shadows.fort[kind])
            if (door && gate?.open === false) panel(index, x, base, slope, stage)
          }
          const { u, v } = frames[stage]
          sprite(index, x - 32, y - 48, u, v, fortTile, fortTile, hp ? base + (corner ? 9 : wallBase) : undefined, hp ? slope * keepSlope : 0)
        }
      } else {
        const door = rampartFrames(entry)
        const center = level.buildings[fort.keep]
        for (const [i, section] of fort.walls.entries()) {
          const { vertical } = section
          const base = cy + section.y * projection
          const x = Math.round(cx + section.x), y = Math.round(base)
          const hp = wallLife(i)
          const stage = pose(i, hp, fort.maxHp, x, y - (vertical ? 37 : 28))
          const reverse = vertical ? section.x > center.x : section.y < center.y
          const shadows = defenseShadows[wall]
          if (hp) cast(x, y, (reverse ? shadows.reverse : shadows.straight)[Number(vertical)])
          const { u, v } = straightTile(wall, vertical, reverse, stage)
          sprite(i, x - 32, y - 40, u, v,
            wallTile, wallTile, hp ? base + (vertical ? legacySideBase : wallBase) : undefined)
        }
        const i = fort.walls.length
        const base = cy + fort.gate.y * projection
        const x = Math.round(cx + fort.gate.x), y = Math.round(base)
        const stage = pose(i, gateLife, gateMax, x, y - 41)
        if (gateLife) {
          cast(x, y, gate?.open === false ? defenseShadows[entry].doors[2] : defenseShadows[entry].gate)
          if (gate?.open === false) {
            panel(i, x, base, 0, stage)
          } else {
            sprite(i, x - 32, y + wallBase, door.u, door.gate + gateHeight, wallTile, wallTile - gateHeight)
          }
          sprite(i, x - 32, y - 40, door.u, door.gate, wallTile, gateHeight, base + wallBase)
        } else sprite(i, x - 32, y - 40, door.u + wallTile * stage, door.wall, wallTile, wallTile)
      }
    }
    for (const section of city) {
      const { index, vertical, maxHp, frames, closed, shadows, kind, tower } = section
      const base = cy + section.y * projection
      const x = Math.round(cx + section.x), y = Math.round(base)
      const hp = captured ? 0 : now ? now.cityWall!.hp[index] : maxHp
      const open = now ? now.cityWall!.open[index] : !!closed
      const target = keepCount + index
      const visible = !view || view.uncropped || (x + 32 > 0 && x - 32 < view.w && y + 16 > 0 && y - 48 < view.h)
      const top = tower ? y + tower.dy - 42 : y - (closed || section.post ? 42 : 31)
      const stage = pose(target, hp, maxHp, x + (tower?.dx ?? 0), visible ? top : undefined)
      if (!visible) continue
      if (hp && tower) {
        const tx = x + tower.dx, ty = y + tower.dy
        const { u, v } = tower.frames[stage]
        cast(tx, ty, tower.shadow)
        sprite(target, tx - 32, ty - 48, u, v, fortTile, fortTile, base + tower.dy + 3)
      }
      if (section.straight) {
        const { reverse } = section
        const material = materialFor(section.material).art
        const { u, v } = straightTile(material, vertical, reverse, stage)
        if (hp) cast(x, y, (reverse ? shadows.reverse : shadows.straight)[Number(vertical)])
        // Only live front-facing posts need depth on both sides of the animated archer.
        const split = view && hp && section.parapet
        const depth = base + (vertical ? cityBase : wallBase)
        const deck = split ? depth - 1 : depth
        sprite(target, x - 32, y - 40, u, v, wallTile, wallTile, hp ? deck : undefined)
        if (split) {
          const front = parapetTile(material, stage)
          sprite(target, x - 32, y - 40, front.u, front.v, wallTile, wallTile, depth)
        }
        continue
      }
      if (hp) cast(x, y, section.archer ? shadows.fort[kind] : shadows.city[closed && !open ? kind + 2 : kind])
      const { u, v } = hp && closed && !open ? closed[stage] : frames[stage]
      sprite(target, x - 32, y - 48, u, v, fortTile, fortTile, hp ? base + wallBase : undefined, hp ? (vertical ? -citySlope : citySlope) : 0)
    }
  }

  function health(bar: (x: number, bottom: number, fraction: number) => void) {
    for (let i = 0; i < bars.length; i += 3) bar(bars[i], bars[i + 1], bars[i + 2])
  }

  // Four extra corners on diagonal keeps, one panel or bridge overlay at the keep gate.
  const sprites = count + (pieces.length ? 5 : fort ? 1 : 0) + sentries.filter(post => post.parapet).length
    + city.filter(section => section.tower).length
  return { draw, drawSentries, sentryCount: sentries.length, health, count, sprites }
}
