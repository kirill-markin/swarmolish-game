import { stepMs, type Command } from '../world.ts'
import { createHorde } from './horde.ts'
import { createStroke } from './stroke.ts'

let horde = createHorde()
const stroke = createStroke(point => horde.spawn(point))
const buffers: ArrayBuffer[] = []
let pending = 0

function publish(): void {
  if (pending >= 3) return
  const snapshot = horde.snapshot(buffers.pop())
  postMessage(snapshot, { transfer: [snapshot.data.buffer] })
  pending++
}

self.onmessage = ({ data }: MessageEvent<Command>) => {
  switch (data.type) {
    case 'recycle':
      buffers.push(data.buffer)
      pending--
      break
    case 'reset':
      stroke.stop()
      horde = createHorde()
      publish()
      break
    case 'stop':
      stroke.stop()
      break
    default:
      stroke.sample(data)
      if (data.type === 'down') publish()
  }
}

setInterval(() => {
  stroke.hold()
  horde.advance()
  publish()
}, stepMs)
