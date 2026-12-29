// Orthographic paint coordinates are forward, right and height above the feet.
// Quantize the lighting on the surface, before sampling either sprite grid.
export type Point3 = [number, number, number]
export type Ramp = readonly number[]
export const ink = [0x180f26, 0x25142a, 0x32203a, 0x4c3047, 0x674257]
export const steel = [0x352344, 0x544565, 0x8e88aa, 0xd4cce1, 0xfffaeb]
export const ivory = [0x754359, 0xad7470, 0xe9b780, 0xffe6af, 0xffffe8]
export const white = [0x574776, 0x9086b7, 0xd4d0ee, 0xfff4e3, 0xffffff]
export const brass = [0x742f23, 0xb55220, 0xee9328, 0xffcf53, 0xfff6ad]
export const fire = [0xab192f, 0xee3822, 0xff7926, 0xffd23c, 0xfffaa1]
export const skin = [0x692d31, 0xac5140, 0xe48b54, 0xffbe78, 0xffdf9c]
export const leather = [0x37162a, 0x662d2a, 0x9d4c2c, 0xcb7739, 0xfaaf59]
export const blue = [0x191c50, 0x293375, 0x2657a9, 0x478ee2, 0x91d5ff]
export const teal = [0x122644, 0x125065, 0x147e85, 0x29b8ab, 0x96edcc]
export const leaf = [0x172636, 0x22483b, 0x357349, 0x72a946, 0xbcd564]
export const red = [0x510f2d, 0x8b172b, 0xc72d30, 0xf45035, 0xff9560]
export const wine = [0x270f2c, 0x511536, 0x842044, 0xba3758, 0xf06362]
export const violet = [0x220f30, 0x41183e, 0x702956, 0xa0406c, 0xe47f88]
export const slag = [0x1e112c, 0x3c213f, 0x613451, 0x93536a, 0xd78977]

export function model(width: number, height: number, scale: number) {
  const size = width * height
  const depth = new Float32Array(size), pixels = new Uint32Array(size)
  let dx = 1, dy = 0, feet = 0, unit = 1
  function start(angle: number, base: number, ratio: number) {
    dx = Math.cos(angle)
    dy = Math.sin(angle)
    feet = base * scale
    unit = scale * ratio
    if (stroke === measure) return
    depth.fill(-Infinity)
    pixels.fill(0)
  }
  let fit = Infinity
  function measure(p: Point3, q: Point3, radius: number, end: number, _color: Ramp) {
    for (const [pos, r] of [[p, radius], [q, end]] as const) {
      const [x, y] = project(pos)
      const reach = y - feet
      fit = Math.min(fit, (width / 2 - scale) / (Math.abs(x - width / 2) + r),
        (reach < 0 ? feet - scale : height - feet - scale) / (Math.abs(reach) + r))
    }
  }
  let stroke = measure
  function fitScale() {
    stroke = paint
    return fit
  }
  function project([f, r, h]: Point3): Point3 {
    const row = dy * f + dx * r
    return [width / 2 + unit * (dx * f - dy * r), feet + unit * (.5 * row - .866 * h), unit * (.866 * row + .5 * h)]
  }

  // A tapered stroke is a sweep of spheres. Keep the nearest lit surface at each sample.
  function paint(p: Point3, q: Point3, radius: number, end: number, color: Ramp) {
    const [x, y, z] = project(p), [u, v, w] = project(q)
    const vx = u - x, vy = v - y, vz = w - z
    const radiusA = Math.max(.6, unit * radius), radiusB = Math.max(.6, unit * end)
    const dr = radiusB - radiusA
    const left = Math.max(0, Math.floor(Math.min(x - radiusA, u - radiusB)))
    const right = Math.min(width, Math.ceil(Math.max(x + radiusA, u + radiusB)))
    const top = Math.max(0, Math.floor(Math.min(y - radiusA, v - radiusB)))
    const bottom = Math.min(height, Math.ceil(Math.max(y + radiusA, v + radiusB)))
    const length = vx * vx + vy * vy - dr * dr
    const slope = length > 0 ? vz / Math.sqrt(length * (length + vz * vz)) : 0
    for (let j = top; j < bottom; j++) {
      for (let i = left; i < right; i++) {
        const px = i + .5 - x, py = j + .5 - y
        const dot = px * vx + py * vy + radiusA * dr
        const start = radiusA * radiusA - px * px - py * py
        // At t the squared half-depth is start + 2*dot*t - length*t*t.
        // Project the front tangent of the sweep and clamp it to the two end caps.
        const mid = length > 0 ? dot / length : 0
        const t = length > 0 ? Math.max(0, Math.min(1, mid + slope * Math.sqrt(Math.max(0, start + mid * dot))))
          : Number(start < 0 || vz + Math.sqrt(Math.max(0, start + 2 * dot - length)) > Math.sqrt(start) && start + 2 * dot >= length)
        const square = start + t * (2 * dot - length * t)
        if (square < 0) continue
        const index = j * width + i, c = Math.sqrt(square)
        const front = z + t * vz + c
        if (front <= depth[index]) continue
        depth[index] = front
        const light = (.48 * c - .5 * (px - t * vx) - .7 * (py - t * vy)) / (radiusA + t * dr)
        const level = light < -.27 ? 0 : light < .09 ? 1 : light < .51 ? 2 : light < .84 ? 3 : 4
        pixels[index] = color[level]
      }
    }
  }
  function ball(p: Point3, radius: number, color: Ramp) {
    stroke(p, p, radius, radius, color)
  }
  function chain(color: Ramp, radius: number, ...points: Point3[]) {
    for (let i = 1; i < points.length; i++) stroke(points[i - 1], points[i], radius, radius, color)
  }
  function ring(center: Point3, length: number, span: number, radius: number, color: Ramp) {
    const [f, r, h] = center
    const points: Point3[] = []
    for (let i = 0; i <= 24; i++) {
      const a = i * Math.PI / 12
      points.push([f + length * Math.cos(a), r + span * Math.sin(a), h])
    }
    chain(color, radius, ...points)
  }
  function print(data: ImageData, x: number, y: number, step: number) {
    const widthOut = width / step, heightOut = height / step
    const edge = Math.max(step, Math.round(scale * .6))
    for (let j = 0; j < heightOut; j++) {
      for (let i = 0; i < widthOut; i++) {
        const a = i * step + Math.floor(step / 2), b = j * step + Math.floor(step / 2)
        const index = b * width + a
        let color = pixels[index]
        const neighbor = Math.max(depth[index - edge], depth[index + edge], depth[index - edge * width], depth[index + edge * width])
        if (neighbor > depth[index] + Math.max(scale * 1.65, 2 * step)) color = 0x241329
        if (!color) continue
        const at = ((j + y) * data.width + x + i) * 4
        data.data[at] = color >> 16
        data.data[at + 1] = color >> 8 & 255
        data.data[at + 2] = color & 255
        data.data[at + 3] = 255
      }
    }
  }
  return { start, get stroke() { return stroke }, ball, chain, ring, print, fitScale }
}

export type Model = ReturnType<typeof model>
