import { field } from './field.ts'
import { worldBattleGround } from './world-ground.ts'
import type { Ground } from './grounds.ts'
import type { Level } from '../world.ts'

self.onmessage = ({ data }: MessageEvent<Level>) => {
  const { canvas, columns, landmarks, mountains } = data.terrain?.world ? worldBattleGround(data) : field(data)
  const ground: Ground = {
    image: canvas.transferToImageBitmap(), mountains: mountains?.transferToImageBitmap(), columns, landmarks,
  }
  self.postMessage(ground, { transfer: ground.mountains ? [ground.image, ground.mountains] : [ground.image] })
}
