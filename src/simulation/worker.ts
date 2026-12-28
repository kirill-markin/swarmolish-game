import { stepMs, type GameCommand, type GameSnapshot } from '../world.ts'
import { createHorde } from './horde.ts'
import { createStroke } from './stroke.ts'

let horde: ReturnType<typeof createHorde> | undefined
let stroke: ReturnType<typeof createStroke> | undefined
const buffers: ArrayBuffer[] = []
let pending = 0
let initial: GameSnapshot | undefined
let dirty = false
let paused = false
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
  const transfer = [snapshot.data.buffer]
  if (snapshot.deathPoses?.length) transfer.push(snapshot.deathPoses.buffer)
  postMessage(snapshot, { transfer })
  pending++
}

self.onmessage = ({ data }: MessageEvent<GameCommand>) => {
  switch (data.type) {
    case 'recycle':
      pending--
      if (!initial) buffers.push(data.buffer)
      flush()
      break
    case 'load':
      paused = data.paused === true
      pause = undefined
      horde = createHorde(data.level, data.sessionId)
      stroke = createStroke(horde.spawn, data.level)
      initial = horde.snapshot(buffers.pop())
      dirty = false
      flush()
      break
    case 'cast':
      if (!paused) horde?.cast(data.spell)
      break
    case 'select':
      stroke?.setEraser(data.tool === 'eraser' ? horde?.erase : undefined)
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
      paused = false
      pause = undefined
      break
    default:
      if (paused || !horde || horde.cleared) return
      stroke?.sample(data)
      if (data.type === 'down') {
        dirty = true
        flush()
      }
  }
}

setInterval(() => {
  if (paused || !horde || horde.cleared) return
  stroke?.hold()
  horde.advance()
  dirty = true
  flush()
}, stepMs)
