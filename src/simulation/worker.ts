import { stepMs } from '../world-core.ts'
import type { GameSnapshot, Point } from '../world.ts'
import { createBattleHorde } from './battle-horde.ts'
import { needsDefenses, type GameCommand, type WorkerReply } from './worker-protocol.ts'
import { createStroke } from './stroke.ts'

// The Vite worker build supplies the hashed module path.
declare const __SWARMOLISH_DEFENSE_CHUNK__: string
type Defenses = typeof import('./defenses.ts')
let defenses: Defenses | undefined
let preparing = false
let defenseFailures = 0

let horde: ReturnType<typeof createBattleHorde> | undefined
const encounters = new Map<number, ReturnType<typeof createBattleHorde>>()
let site: number | undefined
let stroke: ReturnType<typeof createStroke> | undefined
const buffers: ArrayBuffer[] = []
let pending = 0
let initial: GameSnapshot | undefined
let dirty = false
let paused = false
let erasing = false
let eraserLesson: GameSnapshot['eraserLesson']
let pause: Extract<GameCommand, { type: 'pause' }> | undefined

// Keep the load frame and coalesce later ticks, including victory, until a buffer returns.
function flush(): void {
  if (!horde || pending >= 3 || (!initial && !dirty && !pause)) return
  const snapshot = initial ?? horde.snapshot(buffers.pop())
  if (initial) initial = undefined
  else {
    dirty = false
    if (pause) {
      snapshot.pauseRequest = pause.request
      if (pause.troop !== undefined) snapshot.inspectedTroop = horde.inspect(pause.troop)
      pause = undefined
    }
  }
  if (eraserLesson) snapshot.eraserLesson = eraserLesson
  const transfer = [snapshot.data.buffer]
  if (snapshot.deathPoses?.length) transfer.push(snapshot.deathPoses.buffer)
  postMessage(snapshot, { transfer })
  pending++
}

function prepareDefenses(): void {
  if (preparing) return
  if (defenses) {
    postMessage({ type: 'defenses-ready' } satisfies WorkerReply)
    return
  }
  preparing = true
  // A worker's module map can keep a failed fetch. Retry with a fresh URL for the same chunk.
  const path = typeof __SWARMOLISH_DEFENSE_CHUNK__ === 'string' ? __SWARMOLISH_DEFENSE_CHUNK__ : './defenses.ts'
  const pendingModule: Promise<Defenses> = defenseFailures
    ? import(/* @vite-ignore */ path + '?retry=' + defenseFailures)
    : import('./defenses.ts')
  void pendingModule.then(module => {
    preparing = false
    defenses = module
    postMessage({ type: 'defenses-ready' } satisfies WorkerReply)
  }, reason => {
    preparing = false
    defenseFailures++
    postMessage({ type: 'defenses-failed', message: String(reason) } satisfies WorkerReply)
  })
}

function erase(point: Point) {
  if (horde!.erase(point) && eraserLesson) eraserLesson = 'erased'
}

self.onmessage = ({ data }: MessageEvent<GameCommand>) => {
  switch (data.type) {
    case 'recycle':
      pending--
      if (!initial) buffers.push(data.buffer)
      flush()
      break
    case 'prepare-defenses':
      prepareDefenses()
      break
    case 'load': {
      stroke?.stop()
      horde?.clearErasures()
      site = data.site
      const saved = site === undefined ? undefined : encounters.get(site)
      if (saved) {
        saved.equip(data.level, data.sessionId)
        horde = saved
      } else {
        horde = createBattleHorde(data.level, data.sessionId, needsDefenses(data.level) ? defenses : undefined)
        if (data.captured) horde.settle()
      }
      paused = data.paused
      erasing = false
      eraserLesson = undefined
      pause = undefined
      stroke = createStroke(horde.spawn, data.level)
      initial = horde.snapshot(buffers.pop())
      dirty = false
      flush()
      break
    }
    case 'expand':
      horde?.expand(data.field)
      break
    case 'settle':
      horde?.settle()
      dirty = true
      flush()
      break
    case 'zoom-out':
      for (const [id, battle] of encounters) {
        battle.zoomOut()
        if (battle !== horde) battle.clearErasures()
        if (battle.cleared) encounters.delete(id)
      }
      dirty = true
      flush()
      break
    case 'eraser-lesson':
      stroke?.stop()
      eraserLesson = data.active ? 'ready' : undefined
      dirty = true
      flush()
      break
    case 'cast':
      if (!paused && !eraserLesson) horde?.cast(data.spell)
      break
    case 'select':
      erasing = data.tool === 'eraser'
      stroke?.setEraser(erasing ? erase : undefined)
      if (data.tool !== 'eraser') horde?.select(data.tool)
      break
    case 'stop':
      stroke?.stop()
      break
    case 'pause':
      paused = true
      stroke?.stop()
      if (data.request !== undefined) {
        pause = data
        flush()
      }
      break
    case 'resume':
      horde?.clearErasures()
      paused = false
      pause = undefined
      break
    default:
      if (paused || !horde || (eraserLesson && !erasing)) return
      if (site !== undefined && data.type === 'down') encounters.set(site, horde)
      stroke?.sample(data)
      if (data.type === 'down' || horde.cleared || eraserLesson === 'erased') {
        dirty = true
        flush()
      }
  }
}

setInterval(() => {
  if (paused || eraserLesson || !horde || horde.cleared) return
  stroke?.hold()
  horde.advance()
  dirty = true
  flush()
}, stepMs)
