import { field } from './field.ts'
import type { Ground } from './grounds.ts'
import type { Level } from '../world.ts'

self.onmessage = ({ data }: MessageEvent<Level>) => {
  const { canvas, columns, landmarks, mountains } = field(data)
  const ground: Ground = {
    image: canvas.transferToImageBitmap(), mountains: mountains?.transferToImageBitmap(), columns, landmarks,
  }
  self.postMessage(ground, { transfer: ground.mountains ? [ground.image, ground.mountains] : [ground.image] })
}
