import { interpolate } from '../contour.ts'
import { random } from './pixels.ts'

export function grain(seed: number) {
  const roll = random(seed)
  const values = Float32Array.from({ length: 256 ** 2 }, () => roll(256) / 128 - 1)
  const at = (x: number, y: number) => values[(y & 255) * 256 + (x & 255)]
  return (x: number, y: number) => interpolate(x, y, at)
}
export type Grain = ReturnType<typeof grain>

export function tone(palette: number[], value: number) {
  return palette[Math.max(0, Math.min(palette.length - 1, Math.floor(value)))]
}

export function paint(image: ImageData, x: number, y: number, color: number) {
  const i = 4 * (y * image.width + x)
  image.data[i] = color >> 16
  image.data[i + 1] = color >> 8 & 255
  image.data[i + 2] = color & 255
  image.data[i + 3] = 255
}
