import type { iceBoulders } from '../src/rendering/magic-tiles.ts'
import { contours } from './restoration-art.ts'

type Boulder = typeof iceBoulders[number]
type Ice = readonly [x: number, y: number, radius: number, height: number, lean: number, crown: number]

// From the back ridge to the splinters at the foot. Each stone has its own level
// crown and a stepped cut that catches the light on the left.
const outcrops: Record<Boulder, readonly Ice[]> = {
  iceWall: [
    [178, 169, 51, 100, 11, 24], [108, 182, 75, 141, 9, 44],
    [54, 194, 36, 66, -8, 15], [165, 203, 47, 74, 13, 26], [116, 221, 24, 28, -7, 9],
  ],
  iceCrag: [
    [71, 166, 49, 103, -17, 18], [158, 181, 71, 125, -18, 45],
    [92, 206, 56, 76, 8, 31], [201, 202, 33, 54, 10, 12], [158, 223, 23, 24, 3, 10],
  ],
  icePeak: [
    [69, 173, 47, 87, -7, 25], [139, 182, 74, 150, 21, 28],
    [196, 194, 37, 83, 14, 14], [81, 202, 40, 45, -2, 20], [138, 215, 34, 57, -5, 15],
  ],
}

export function paintIce(ctx: OffscreenCanvasRenderingContext2D, kind: Boulder, size: number) {
  const draw = contours(ctx, size)
  const deep = '#183455', blue = '#25578c', shade = '#347cb6', face = '#50b0dc'
  const frost = '#87e0f6', snow = '#baf7fe', white = '#f6ffff'

  for (const [x, y, r, h, dx, w] of outcrops[kind]) {
    const l = x - r, b = y + r / 2, t = y - h, c = x + dx, f = t + w / 2
    const a = c - w, z = c + w
    const m = y - h * .38, k = l + r * .19, n = x + r * .86
    draw('#17294566', l,y, x,y-r/2, x+r+8,y+5, x+8,b+5, x,b)
    draw(deep, l,y, k,m, a,t, c,t-w/2, z,t, n,m, x+r,y, x+5,b-2.5, x-6,b-3)
    draw(blue, x,b-5, c,f, z,t, n,m, x+r-5,y-3)
    draw(shade, c,f, z,t, n,m, c+w*.57,m-5, x,b-5)
    draw(face, l+3,y-2, k,m, a,t, c,f, x,b-5)
    draw(frost, k,m, a,t, c,f, a+w*.29,m-9)
    draw(blue, l+3,y-2, k,m, a+w*.29,m-9, x,b-5)
    draw(shade, k,m, a+w*.29,m-9, x,b-5, x-r*.34,y-4)
    draw(face, k,m, a+w*.29,m-9, x,b-5, x-r*.34,m+6)
    draw(snow, a,t, c,t-w/2, z,t, c,f)
    draw(frost, c,t-w/2, z,t, c+w*.41,t+2, c+w*.12,t, c+w*.25,t-3)
    draw(face, c+w*.38,t-2, c+w*.66,t+1, c+w*.47,t+3, c+w*.51,t+1)
    draw(white, a,t, c,t-w/2, c+.46*w,t-.27*w, c-.32*w,t-.16*w, a+.18*w,t+.09*w, a+.06*w,t+.34*w)
    draw('#d9fcff', a,t, c,f-4, z,t, c+2,f+1, c-1,f+13, c-4,f)
    draw(snow, k,m, a+w*.29,m-9, x-r*.34,m+6)
    draw(frost, c+w*.57,m-5, n,m, x+r*.55,m+4)
    draw(blue, n,m, x+r*.55,m+4, x+r*.53,y-r*.12)
    draw(shade, x+2,b-6, x+r-6,y-3, x+r*.55,y+3, x+r*.56,y-6)
    if (r > 45) {
      draw(white, a+6,t+13, a+13,t+17, k+7,m-16)
      draw(snow, a+18,t+19, a+21,t+21, k+15,m-23)
      draw(blue, n,m, z-3,t+4, z-8,t+19, n-11,m-22, n-8,m-17, n-12,m-9)
      draw('#baeaff', c,f, c-2,f+13, c-7,f+12, c-6,f+20, x-10,m+6, x-6,m-2, x-2,m+4)
      draw(frost, x-7,m+13, x-3,m+9, x-2,b-19)
      draw(face, x+r*.54,m+7, x+r*.8,m+3, x+r*.63,m+12, x+r*.65,m+15, x+r*.48,y)
      draw('#195382', x+r*.41,m+7, x+r*.35,m+25, x+r*.12,y+4, x+r*.28,m+25)
      draw(frost, k+1,m+1, k+10,m+3, k+4,m+12, l+6,y-5)
      draw('#c8ffff', c-9,f+15, c-6,f+11, c-10,m-15)
      draw(snow, k,m, x-r*.34,m+6, x-r*.41,m+10)
      draw(face, c+w*.58,f-2, c+w*.78,f-6, c+w*.6,m-15)
      draw(blue, c+w*.09,f+10, c+w*.27,f+27, c+w*.21,f+35, c+w*.41,m-6, c+w*.16,f+36, c+w*.2,f+28)
      if (r > 65) {
        draw(blue, a+5,t+46, a+20,t+49, a+24,t+58, a+38,t+55, a+22,t+61, a+19,t+51)
        draw(snow, a+5,t+46, a+18,t+51, a+20,t+57, a+16,t+53)
        draw('#77cced', a+24,t+58, a+32,t+76, a+22,t+61)
        draw(white, a+5,t+6, a+12,t+8, a+9,t+17)
      }
    }
  }
  for (const [x, y, w] of [[35, 205, 11], [58, 217, 8], [178, 220, 14], [193, 221, 5], [223, 202, 9]]) {
    draw(blue, x-w,y, x-w/3,y-w, x+w*.6,y-w*.62, x+w,y, x,y+w/2)
    draw(snow, x-w,y, x-w/3,y-w, x+w*.6,y-w*.62, x,y-w*.3)
    draw(face, x-w,y, x,y-w*.3, x,y+w/2)
  }
}
