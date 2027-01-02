import type { StagingView } from './frame.ts'
import { bolt } from '../content/battle-rules.ts'
import { direction } from '../facing.ts'
import { citySections, perimeterGeometry } from '../city-wall.ts'
import { mix } from '../random.ts'
import { diagonalStep, fortGeometry } from '../fort.ts'
import { materialFor, type MaterialRecipe } from '../content/materials.ts'
import { fortMaterial, projection, type Bolt, type BuildingCondition, type GameSnapshot, type Level } from '../world.ts'
import { cityGate, cityTile, firingPost, gatePanel } from './city-art.ts'
import { fortArt, fortPoses, fortTile } from './fort-art.ts'
import type { DisasterFrame } from './disaster-frame.ts'
import { gateMotion, gateSize, gateTop, openGate, slidingPanel, slidingShadow } from './gate-motion.ts'
import { gateHeight, legacySideBase, rampartFrames, rubble, sideBase, straightTile, wallBase, wallTile } from './rampart.ts'
import { defenseShadows, type Shadow } from './shadows.ts'
import { standFrame } from './troop.ts'
import { sentryShot } from './unit-sheet.ts'

type Layout = Pick<Level, 'race' | 'buildings' | 'fort' | 'cityWall'>
type Condition = BuildingCondition & Partial<Pick<DisasterFrame, 'tick' | 'bolts' | 'recentHits' | 'beforeImpact'>>
type Sprite = (index: number, x: number, y: number, u: number, v: number, w: number, h: number, depth?: number, slope?: number, finish?: number) => void
type Cast = (x: number, y: number, shadow: Shadow) => void
type Health = (x: number, bottom: number, fraction: number, material: MaterialRecipe) => void

// The round posts project past the ends of the wall span. Bring the whole
// gate forward so the next battlement clears the nearer post on either slope.
function diagonalGate(x: number, y: number, vertical: boolean) {
  return { x: x + (vertical ? 3 : -3), y: y + 6 }
}

function shotPose(shot: Bolt | undefined, tick: number | undefined) {
  const age = shot && tick !== undefined ? tick + bolt.flightTicks - shot.impact : Infinity
  return age < 3 ? 0 : age < 7 ? 1 : undefined
}

function volley(now: Condition | undefined, x: number, y: number) {
  return shotPose(now?.bolts?.find(b => b.x === x && b.y === y), now?.tick)
}

// Only the fractional style carries slope. Reuse the integer part for a stable
// finish without storing a per-section palette or hashing every frame.
const finishes = Uint8Array.from({ length: 64 }, (_, index) => 1 + mix(index) % 5)

export function createDefenses(level: Layout) {
  const { fort, cityWall, race } = level
  const keepCount = fort ? fort.walls.length + 1 : 0
  const wall = fort && materialFor(fortMaterial(race, fort, 'rampart')).art
  const entry = fort && materialFor(fortMaterial(race, fort, 'gate')).art
  const pieces = fort && wall && entry ? fortArt(fort, level.buildings[fort.keep], wall, entry).map(piece => {
    if (piece.kind >= 9) return { ...piece, ...diagonalGate(piece.x, piece.y, piece.kind === 10) }
    if (!cityWall?.bastion || piece.kind >= 4) return piece
    const kind = piece.kind + 4
    return { ...piece, kind, frames: fortPoses(wall, kind) }
  }) : []
  const shutter = cityWall?.bastion && entry && fort
    ? fortPoses(entry, Number(fort.gate.x > level.buildings[fort.keep].x)) : undefined
  const keepMotion = gateMotion()
  const city = cityWall ? citySections(cityWall).map(section => {
    const material = materialFor(section.material).art
    const { vertical, side, post, gate } = section
    const direction = Number(vertical)
    const reverse = side === 'ne' || side === 'nw'
    const kind = direction + Number(reverse) * 2 + (gate ? cityGate : section.archer ? 4 : 0)
    const frames = fortPoses(gate ? 'wood' : material, section.archer ? kind : direction)
    if (!section.archer) for (let i = 0; i < 3; i++) frames[i] = cityTile(material, kind, i)
    const parapet = section.straight && post && !vertical && !reverse
    const position = gate && !section.straight && diagonalGate(section.x, section.y, vertical)
    return { ...section, ...position, frames, kind, reverse, parapet, art: material, motion: gate && gateMotion(), shadows: defenseShadows[material] }
  }) : []
  const geometry = fortGeometry(fort)
  const keepSlope = geometry.diagonal ? geometry.stepY / diagonalStep : 0
  const citySlope = perimeterGeometry(cityWall).stepY / diagonalStep
  const cityBase = cityWall?.profile === 3 ? sideBase : legacySideBase
  const count = keepCount + city.length
  const sentries = city.filter(w => w.straight && w.post && !w.gate)
  const breaches: number[] = []
  let session: number | undefined

  // Straight spans lack the built-in archers of the diagonal rampart sprites.
  function drawSentries(view: StagingView, now: GameSnapshot, body: (x: number, feet: number, elevation: number, facing: number, frame: number, section: number) => void) {
    for (const post of sentries) {
      if (!now.cityWall!.hp[post.index]) continue
      const x = Math.round(view.cx + post.x), y = view.cy + post.y * projection
      if (!view.uncropped && (x + 20 < 0 || x - 20 > view.w || y < 0 || y - 48 > view.h)) continue
      const shot = now.bolts.find(b => b.x === post.x && b.y === post.y)
      const aim = shot ? Math.atan2(shot.toY - post.y, shot.toX - post.x)
        : post.vertical ? (post.x < cityWall!.center.x ? Math.PI : 0)
        : (post.y < cityWall!.center.y ? -Math.PI / 2 : Math.PI / 2)
      const pose = shotPose(shot, now.tick)
      const facing = direction(aim), frame = pose === undefined ? standFrame : sentryShot + pose
      const inset = post.vertical ? (post.reverse ? -4.5 : 4.5) : post.parapet ? 6 : 0
      const depth = y + (post.vertical ? cityBase : wallBase) + (post.parapet ? -.5 : .5)
      const deck = Math.round(y) - (!post.vertical && post.reverse ? 3.5 : 12)
      body(x + inset, depth, depth - deck, facing, frame, keepCount + post.index)
    }
  }

  function draw(view: StagingView | undefined, state: Condition | 'captured' | undefined, time: number, reduced: boolean, cast: Cast, sprite: Sprite, health?: Health) {
    const captured = state === 'captured'
    const now = captured ? undefined : state
    const cx = view?.cx ?? 0, cy = view?.cy ?? 0
    const fresh = session !== now?.sessionId
    session = now?.sessionId
    function pose(index: number, hp: number, max: number, x: number, bottom: number | undefined, material: MaterialRecipe) {
      if (hp > 0) {
        breaches[index] = Infinity
        if (health && bottom !== undefined && (hp < max || now?.recentHits?.has(now.hp.length + index))) {
          health(x, bottom, hp / max, material)
        }
        return Math.min(2, Math.floor(3 * (1 - hp / max)))
      }
      if (fresh) {
        // The first projected frame can already include one or more hits.
        const prior = now?.beforeImpact
        const standing = index >= keepCount ? prior?.cityWall?.hp[index - keepCount]
          : index === keepCount - 1 ? prior?.keepGate?.hp : prior?.wallHp[index]
        breaches[index] = standing ? time : -Infinity
      } else if (breaches[index] === Infinity) breaches[index] = time
      return reduced ? rubble : Math.min(rubble, 3 + Math.floor((time - breaches[index]) / 90))
    }
    function doorPanel(opening: number, index: number, x: number, base: number, slope: number, stage: number, material: MaterialRecipe, posts: Shadow) {
      const keep = index < keepCount
      const armor = keep && slope ? shutter : undefined
      const angle = slope * (keep ? keepSlope : citySlope)
      const y = Math.round(base)
      if (opening === openGate) {
        cast(x, y, posts)
      } else if (opening) {
        cast(x, y, slidingShadow(slope, material, !!armor, opening))
        const { u, v } = slidingPanel(slope, armor ? material : undefined, stage, opening)
        sprite(index, x - gateSize / 2, y - gateTop, u, v, gateSize, gateSize, base + wallBase, angle)
      } else {
        cast(x, y, defenseShadows[material].doors[slope ? Number(slope < 0) : 2])
        const { u, v } = armor ? armor[stage] : gatePanel(slope, stage)
        sprite(index, x - 32, y - 48, u, v, fortTile, fortTile, base + wallBase, angle)
      }
    }
    function straightGate(section: typeof city[number], target: number, x: number, base: number, stage: number, opening: number) {
      const { vertical, reverse, art, shadows } = section
      const y = Math.round(base)
      if (!vertical) doorPanel(opening, target, x, base + 2, 0, stage, art, shadows.gate)
      else if (opening < openGate) {
        // Edge-on, the timber shutter slides behind the far post.
        const travel = Math.round(2 * cityBase * opening / openGate)
        const { u, v } = straightTile('wood', true, reverse, stage)
        cast(x, y - travel, (reverse ? defenseShadows.wood.reverse : defenseShadows.wood.straight)[1])
        sprite(target, x - 32, y - 40 - travel, u, v, wallTile, wallTile, base + cityBase - travel)
      }
      for (const sign of [-1, 1]) {
        const kind = 4 + Number(vertical ? sign > 0 : reverse)
        const { u, v } = cityTile(art, kind, stage)
        const tx = x + (vertical ? (reverse ? 1 : -1) * (sign === 1 ? 12 : 9) : sign * 22)
        const dy = vertical ? cityBase * sign : 2
        if (vertical) cast(tx, y + dy, shadows.city[kind])
        sprite(target, tx - 32, y + dy - 48, u, v, fortTile, fortTile, base + dy + wallBase)
      }
    }
    if (fort && wall && entry) {
      const gate = now?.keepGate
      const gateLife = captured ? 0 : gate?.hp ?? (now?.hp[fort.keep] === 0 ? 0 : 1)
      const wallLife = (index: number) => captured ? 0 : now?.wallHp[index] ?? fort.maxHp
      const gateMax = gate?.maxHp ?? 1
      const doorMaterial = cityWall?.bastion ? wall : 'wood'
      const opening = keepMotion(gate?.open !== false, time, fresh || reduced || breaches[fort.walls.length] !== Infinity)
      if (pieces.length) {
        for (const piece of pieces) {
          const { kind, index, frames } = piece
          const base = cy + piece.y * projection
          const x = Math.round(cx + piece.x), y = Math.round(base)
          const door = kind >= 9, corner = kind === 8
          const direction = door ? kind - 9 : kind % 2
          const slope = corner ? 0 : direction ? -1 : 1
          const hp = door ? gateLife : wallLife(index)
          const stage = pose(index, hp, door ? gateMax : fort.maxHp, x, corner ? undefined : y - (door ? 48 : 37), door ? doorMaterial : wall)
          if (hp) {
            if (door) doorPanel(opening, index, x, base, slope, stage, entry, defenseShadows[entry].fort[kind])
            else cast(x, y, defenseShadows[wall].fort[kind])
          }
          const shot = hp && kind >= 4 && kind < 8 ? volley(now, piece.x, piece.y) : undefined
          const { u, v } = shot === undefined ? frames[stage] : firingPost(wall, kind - 4, stage, shot)
          sprite(index, x - 32, y - 48, u, v, fortTile, fortTile, hp ? base + (corner ? 9 : wallBase) : undefined, hp ? slope * keepSlope : 0, hp && kind < 8 ? finishes[index & 63] : 0)
        }
      } else {
        const door = rampartFrames(entry)
        const center = level.buildings[fort.keep]
        for (const [i, section] of fort.walls.entries()) {
          const { vertical } = section
          const base = cy + section.y * projection
          const x = Math.round(cx + section.x), y = Math.round(base)
          const hp = wallLife(i)
          const stage = pose(i, hp, fort.maxHp, x, y - (vertical ? 37 : 28), wall)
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
        const stage = pose(i, gateLife, gateMax, x, y - 41, doorMaterial)
        if (gateLife) {
          doorPanel(opening, i, x, base, 0, stage, entry, defenseShadows[entry].gate)
          if (opening === openGate) {
            sprite(i, x - 32, y + wallBase, door.u, door.gate + gateHeight, wallTile, wallTile - gateHeight)
          }
          sprite(i, x - 32, y - 40, door.u, door.gate, wallTile, gateHeight, base + wallBase)
        } else sprite(i, x - 32, y - 40, door.u + wallTile * stage, door.wall, wallTile, wallTile)
      }
    }
    for (const section of city) {
      const { index, vertical, maxHp, frames, shadows, kind } = section
      const base = cy + section.y * projection
      const x = Math.round(cx + section.x), y = Math.round(base)
      const hp = captured ? 0 : now ? now.cityWall!.hp[index] : maxHp
      const open = now ? now.cityWall!.open[index] : !!section.gate
      const target = keepCount + index
      const opening = section.motion?.(!!open, time, fresh || reduced || breaches[target] !== Infinity) ?? openGate
      const offset = section.gate && section.straight && vertical ? -cityBase : 0
      const visible = !view || view.uncropped || (x + 32 > 0 && x - 32 < view.w && y + 16 > 0 && y + offset - 48 < view.h)
      const top = y + offset - (section.gate || section.post ? 42 : 31)
      const stage = pose(target, hp, maxHp, x, visible ? top : undefined, section.gate ? 'wood' : section.art)
      if (!visible) continue
      if (section.straight) {
        const { reverse } = section
        if (hp && section.gate) {
          straightGate(section, target, x, base, stage, opening)
          continue
        }
        const { u, v } = straightTile(section.art, vertical, reverse, stage)
        if (hp) cast(x, y, (reverse ? shadows.reverse : shadows.straight)[Number(vertical)])
        const depth = base + (vertical ? cityBase : wallBase)
        sprite(target, x - 32, y - 40, u, v, wallTile, wallTile, hp ? depth : undefined)
        continue
      }
      const slope = vertical ? -1 : 1
      if (hp && section.gate) doorPanel(opening, target, x, base, slope, stage, section.art, shadows.city[kind])
      else if (hp) cast(x, y, section.archer ? shadows.fort[kind] : shadows.city[kind])
      const shot = hp && section.archer ? volley(now, section.x, section.y) : undefined
      const { u, v } = shot !== undefined ? firingPost(section.art, kind - 4, stage, shot) : frames[stage]
      sprite(target, x - 32, y - 48, u, v, fortTile, fortTile, hp ? base + wallBase : undefined, hp ? slope * citySlope : 0, hp && !section.gate ? finishes[target & 63] : 0)
    }
  }

  const sprites = city.reduce((total, section) => {
    return total + (section.gate ? section.straight ? 3 : 2 : 1)
  }, keepCount + (pieces.length ? 5 : fort ? 1 : 0))
  return { draw, drawSentries, sentryCount: sentries.length, count, sprites }
}
