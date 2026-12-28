import { field } from './field.ts'
import type { Ground } from './grounds.ts'
import type { Level } from '../world.ts'

function send({ canvas, columns, landmarks, mountains }: ReturnType<typeof field>) {
  const ground: Ground = {
    image: canvas.transferToImageBitmap(), mountains: mountains?.transferToImageBitmap(), columns, landmarks,
  }
  self.postMessage(ground, { transfer: ground.mountains ? [ground.image, ground.mountains] : [ground.image] })
}

function report(error: Error) {
  // Report through the same worker error event as a synchronous paint failure.
  setTimeout(() => { throw error }, 0)
}
self.onmessage = ({ data }: MessageEvent<Level>) => {
  if (data.terrain?.world) {
    void import('./world-ground.ts').then(({ worldBattleGround }) => send(worldBattleGround(data))).catch(report)
  } else send(field(data))
}
