import type { GameSnapshot, Point, Tool } from '../world.ts'
import type { createBattleHorde, Summons } from './battle-horde.ts'
import type { Region } from './worker-protocol.ts'
import { createStroke } from './stroke.ts'

type Horde = ReturnType<typeof createBattleHorde>
type District = Point & { id: number, battle: Horde }
type Entry = Region['add'][number]

export function battleRegion(encounters: Map<number, Horde>, create: (entry: Entry) => Horde, summons: Summons) {
  let active: District[] = []
  let stroke: ReturnType<typeof createStroke> | undefined
  let tool: Tool | undefined
  let checkpoint: number | undefined
  const won = new Set<number>()

  function closest(x: number, y: number, gap: number, source?: District) {
    let best: District | undefined, nearest: District | undefined, distanceToCenter = Infinity
    for (const other of active) {
      if (other === source || other.battle.cleared) continue
      const dx = x - other.x, dy = y - other.y
      const center = dx * dx + dy * dy
      if (!source && center < distanceToCenter) {
        nearest = other
        distanceToCenter = center
      }
      const distance = other.battle.targetGap(dx, dy)
      if (distance < gap) {
        best = other
        gap = distance
      }
    }
    return best ?? nearest
  }

  function erase({ x, y }: Point) {
    for (const d of active) d.battle.erase({ x: x - d.x, y: y - d.y })
  }

  function select(next: Tool) {
    tool = next
    stroke?.setEraser(next === 'eraser' ? erase : undefined)
    if (next !== 'eraser') for (const d of active) d.battle.select(next)
  }

  function update({ sites, add, sessionId }: Region) {
    for (const { id, battle } of active) {
      if (!sites.some(site => site.id === id) && (!battle.touched || (battle.cleared && !battle.count))) encounters.delete(id)
    }
    for (const entry of add) {
      const { id, level, captured } = entry
      let battle = encounters.get(id)
      if (!battle) {
        battle = create(entry)
        if (captured) battle.settle()
        encounters.set(id, battle)
      } else {
        battle.equip(level, sessionId)
        if (entry.field) battle.expand(entry.field)
      }
      stroke ??= createStroke(point => {
        const { x, y } = point
        const destination = closest(x, y, Infinity)
        if (!destination) return
        const { battle, id } = destination
        if (battle.spawn({ ...point, x: x - destination.x, y: y - destination.y })) checkpoint = id
      }, level)
    }
    active = sites.map(site => ({ ...site, battle: encounters.get(site.id)! }))
    if (tool !== undefined) select(tool)
    return active[0]?.battle
  }

  function advance() {
    stroke?.hold()
    for (const { id, battle } of active) {
      if (battle.cleared) continue
      battle.advance()
      if (battle.cleared) won.add(id)
    }
    if (active.length < 2) return
    for (const source of active) {
      if (!source.battle.count) continue
      source.battle.regroup((x, y, gap) => {
        const wx = source.x + x, wy = source.y + y
        // Keep a moving column committed when two targets are almost equidistant.
        const next = closest(wx, wy, gap - 24, source)
        if (!next) return
        return soldier => {
          if (!next.battle.arrive(wx - next.x, wy - next.y, soldier)) return false
          if (source.battle.cleared) checkpoint = next.id
          return true
        }
      }, summons.tick)
    }
  }

  function frame(snapshot: GameSnapshot, buffers: ArrayBuffer[], transfer: ArrayBuffer[]) {
    snapshot.district = active[0]?.id
    snapshot.neighbors = active.slice(1).map(({ battle, id }) => {
      const next = battle.snapshot(buffers.pop())
      next.summonTick = summons.tick
      transfer.push(next.data.buffer)
      if (next.deathPoses?.length) transfer.push(next.deathPoses.buffer)
      return { id, frame: next }
    })
    if (won.size) {
      snapshot.captures = [...won]
      won.clear()
    }
    snapshot.checkpoint = checkpoint
    checkpoint = undefined
  }

  return { update, advance, frame, select, get stroke() { return stroke },
    get active() { return active } }
}
