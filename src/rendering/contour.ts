export { grain, type Grain } from '../contour.ts'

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
