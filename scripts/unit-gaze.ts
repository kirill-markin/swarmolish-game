import { pixels } from '../src/rendering/pixels.ts'
import { eyeHeight, eyeWidth, irises, slotGlint, slotY, type Iris } from '../src/rendering/macro-unit-layout.ts'

// The iris ramps run from the shadow of the upper lash to transmitted light below.
const ramps: Record<Iris, number[]> = {
  ember:   [0x70182b, 0xbc2a14, 0xf75611, 0xff9f14, 0xffdc27, 0xfffa86],
  coals:   [0x86221a, 0xdc470e, 0xff8911, 0xffbe15, 0xffeb30, 0xfffea0],
  jade:    [0x15353f, 0x126146, 0x149769, 0x27d980, 0xbaff84, 0xf2ffe0],
  furnace: [0x9e2710, 0xe94b13, 0xff9f00, 0xffd911, 0xfff56d, 0xfffebe],
  amber:   [0x391933, 0x703036, 0xa94425, 0xd57323, 0xffc448, 0xffef99],
  moss:    [0x122336, 0x184041, 0x286850, 0x589345, 0xa6c85c, 0xffef93],
  marine:  [0x191c4a, 0x293979, 0x24639a, 0x229bc1, 0x50e9d8, 0xcdf9f8],
  hazel:   [0x311937, 0x56213a, 0x773834, 0xb45b2e, 0xf29234, 0xffda73],
  horse:   [0x27142b, 0x392239, 0x60303d, 0x873f27, 0xc36c29, 0xe7a74f],
  visor:   [0x152041, 0x1b3573, 0x177bb8, 0x53c6ec, 0xb0f9fc, 0xffffff],
  lens:    [0x631c31, 0xaa2f17, 0xef6210, 0xff9f17, 0xffe235, 0xfffed8],
  bell:    [0x7d3222, 0xc8640d, 0xe38b14, 0xffb400, 0xffec6a, 0xfff8d7],
}
const ink = 0x210f26

function iris(x: number, y: number, kind: Iris, slit: boolean) {
  const palette = ramps[kind]
  const r = Math.hypot(x, y)
  const angle = Math.atan2(y, x)
  const ray = Math.sin(angle * 31 + r * 2) + .62 * Math.cos(angle * 57 - r * 4) + .45 * Math.sin(angle * 13)
  const pupil = slit ? Math.abs(x) * 3.8 + y * y * 1.33 : Math.hypot(x, y) * 1.78
  let color = palette[Math.min(5, Math.max(0, Math.floor(2.65 + y * 2.45 + ray * .62)))]
  if (r > .88 + .025 * ray) color = palette[y > .35 ? 2 : 0]
  if (r > .96) color = ink
  if (pupil < 1.29 + ray * .1 && r < .88) color = palette[y > -.15 ? 4 : 2]
  if (pupil < 1.1) color = palette[0]
  if (pupil < 1) color = y < -.1 ? 0x110b22 : 0x230f29
  if (pupil < .91 && y > .24) color = 0x3e1830
  // A glimmer of crenellated towers reflected across the pupil.
  if (slit && pupil < .91 && y > -.16 && y < .39) {
    const slope = .11 + .16 * x
    const tower = Math.abs(x + .09) < .053 || Math.abs(x - .12) < .034
    const wall = tower ? -.022 : slope
    const merlon = Math.floor((x + 1) * 47) % 2
    if (y < wall - merlon * .03) color = y < -.1 ? 0x43213e : 0x773449
    if (tower && y > .045 && y < .11 && Math.abs(x + .09) < .013) color = 0xffc665
  }
  // Reflection of a split window and a cool arc opposite the key light.
  if (r < .88 && y < -.23 + .16 * x && y > -.48 + .11 * x && pupil < 1.16) color = 0x453850
  if (r > .71 && r < .78 && y > .43 && x > -.1 && ray > -.5) color = palette[5]
  if (Math.hypot(x + .39, y + .33) < .227) color = palette[5]
  if (Math.hypot(x + .41, y + .35) < .176 || Math.hypot(x + .1, y + .46) < .071 ||
      Math.hypot(x - .38, y - .37) < .085 || Math.hypot(x - .56, y - .27) < .034) color = 0xffffff
  return color
}

function metal(x: number, y: number, kind: 'lens' | 'bell' | 'visor' | 'furnace', light: number) {
  const p = ramps[kind]
  const r = Math.hypot(x, y)
  if (kind === 'visor' || kind === 'furnace') {
    const slot = y - slotY(x)
    if (Math.abs(x) > .84 || Math.abs(slot) > .17) return 0
    if (slot < -.11 || slot > .105) return ink
    const glow = light - 4 * (Math.abs(x) - slotGlint) ** 2 - Math.abs(slot) * 3
    return p[Math.max(0, Math.round(5 * glow))]
  }
  if (r > .69) return 0
  if (r > .63) return ink
  if (r > .52) return p[(x + y < -.2 || x + y > .63) ? 4 : 2]
  if (r > .45) return p[0]
  if (kind === 'lens') return iris(x * 2.1, y * 2.1, kind, true)
  const cross = Math.min(Math.abs(x), Math.abs(y)) < .07 || Math.hypot(Math.abs(x) - .26,y) < .145 ||
    Math.hypot(Math.abs(y) - .26,x) < .145
  if (!cross) return p[y < 0 ? 1 : 2]
  return p[x + y < -.15 ? 5 : x + y < .17 ? 4 : 3]
}

function eye(x: number, y: number, kind: Iris, open: number, glance: number) {
  if (kind === 'visor' || kind === 'furnace' || kind === 'bell' || kind === 'lens') return metal(x, y, kind, open)
  const slit = kind === 'ember' || kind === 'coals' || kind === 'jade'
  const lid = slit ? 0x872032 : 0xb9573c
  const curve = Math.max(0, 1 - (x / .8) ** 2)
  const tilt = slit ? .43 * x : -.06 * x
  const lower = tilt + (slit ? .37 : .58) * curve ** .66
  const upper = lower - (slit ? .73 : 1.14) * curve ** .65
  const rim = upper + (lower - upper) * (1 - open)
  if (Math.abs(x) > .86) return 0
  if (y < upper - .15 && y > upper - .19 && x > -.57 && x < .09) return lid
  if (y > lower + .13 && y < lower + .16 && x > -.24 && x < .49) return lid
  if (y > lower + .07 && y < lower + .11 && x > -.4 && x < .09) return slit ? 0xfe733f : 0xffcf88
  if (y < upper - .13 || y > lower + .09) return 0
  if (y > lower + .045) return Math.abs(x) < .43 ? lid : 0
  if (open === 0 && !slit) {
    const lash = .18 - .44 * x * x
    if (Math.abs(y - lash) < .085) return ink
    if (kind === 'horse') return y < lash ? 0x9c552a : 0xba6b30
    return y < lash ? 0xf6a364 : 0xffc689
  }
  if (y > lower || y < rim && y >= rim - .13) return ink
  if (y < rim) {
    if (y < upper - .095) return x < 0 && x > -.6 ? lid : 0
    return y < rim - .17 ? lid : slit ? 0xe74431 : 0xf69555
  }
  if (open === 0) return ink
  const dx = (x - .066 - glance) / (slit ? .389 : .49), dy = (y + .04) / (slit ? .45 : .62)
  if (Math.hypot(dx, dy) < 1) return iris(dx, dy, kind, slit)
  const shade = y < rim + .12 || x > .59
  if (slit) return ramps[kind][shade ? 3 : y > lower - .08 ? 4 : 5]
  return shade ? 0xd39b88 : 0xffefd2
}

// An ivory hook with a cut tip, growth rings, a warm reflected edge and a nick.
function horn(x: number, y: number) {
  const t = (y + .67) / 1.32
  if (t <= 0 || t >= 1) return 0
  const middle = -.32 + .75 * t - .27 * t * t
  const radius = Math.pow(t, .77) * Math.pow(1 - t, .31) * 1.04
  const u = (x - middle) / radius, v = t - .055 * (1 - u * u) + u * .04
  if (Math.abs(u) > 1 || (u > .74 && Math.abs(v - .42) < .03 * (u - .74))) return 0
  if (Math.abs(u) > .9 || t > .956) return ink
  if (u > .62 || t > .86) return 0xac5345
  if (u > .31 || t > .74) return 0xe18b52
  if (Math.abs(v - .64) < .01 && u < -.1 || Math.abs(v - .38) < .007 && u > -.25) return 0xde925b
  if (u < -.57) return 0xffdf85
  if (u < -.25 && t < .58 || t < .25) return 0xfffbdc
  return 0xffd595
}

export function paintGaze() {
  const { ctx, canvas } = pixels(7 * eyeWidth, (irises.length + 2) * eyeHeight)
  const image = ctx.createImageData(canvas.width, canvas.height)
  for (let row = 0; row <= irises.length + 1; row++) {
    for (let frame = 0; frame < (row === irises.length ? 1 : row > irises.length ? 6 : 7); frame++) {
      const open = [1, .78, .44, .16, 0, 1, 1][frame]
      const glance = frame === 5 ? -.075 : frame === 6 ? .058 : 0
      for (let j = 0; j < eyeHeight; j++) for (let i = 0; i < eyeWidth; i++) {
        const x = (2 * i + 1 - eyeWidth) / eyeWidth, y = (2 * j + 1 - eyeHeight) / eyeWidth
        const color = row > irises.length ? ornament(x, y, frame) : row === irises.length ? horn(x, y) : eye(x, y, irises[row], open, glance)
        if (!color) continue
        const index = ((row * eyeHeight + j) * canvas.width + frame * eyeWidth + i) * 4
        image.data[index] = color >>> 16
        image.data[index+1] = color >>> 8 & 255
        image.data[index+2] = color & 255
        image.data[index+3] = 255
      }
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

function ornament(x: number, y: number, index: number) {
  const r = Math.hypot(x, y)
  if (index === 0) {
    // Tapering keratin striae and a chipped cutting edge.
    const u = x - y * .21 + y * y * .36
    if (Math.abs(u + .19) < .068 - y * .06 && Math.abs(y) < .59) return 0xfffce5
    if (Math.abs(u - .14) < .027 && y > -.38 && y < .3) return 0xe89954
    if (Math.abs(y + .12 + x * .26) < .021 && x > -.1 && x < .33) return 0xb06342
    if (Math.abs(y + .07 + x * .26) < .03 && x > -.1 && x < .27) return 0xffedbe
  }
  if (index === 1 || index === 2) {
    // Thread passes through two dark punch holes, then catches the light.
    const u = (x + .75) % .5 - .25
    if (Math.abs(x) > .67) return 0
    if (Math.hypot(u - .14, y + .14) < .085 || Math.hypot(u + .14, y - .14) < .085) return 0x72392d
    if (Math.abs(u) > .15) return 0
    if (Math.abs(y + u - .04) < .065) return index === 1 ? 0x78524a : 0xb75616
    if (Math.abs(y + u + .05) < .056) return index === 1 ? 0xfbe29b : 0xfff5aa
  }
  if (index === 3 || index === 4) {
    const gold = index === 4
    const shade = gold ? 0xb34617 : 0x573b4c
    const shine = gold ? 0xffea73 : 0xd5c8d1
    if (Math.abs(y - .06) < .015 && Math.abs(x) < .77) return shine
    if (Math.abs(y) < .021 && Math.abs(x) < .85) return shade
    if (r > .47) return 0
    if (r > .4) return y + x < 0 ? shade : shine
    if (r > .34) return y + x < 0 ? shine : shade
    if (r > .23) return shade
    if (x + y < -.1) return 0xfff8dd
    return x + y < .1 ? shine : gold ? 0xf08718 : 0x92778d
  }
  if (index === 5) {
    const bevel = Math.abs(x) + Math.abs(y) * .68
    if (bevel < .41) return x < 0 ? 0xffb03d : 0xe4401e
    if (bevel < .48) return 0x622143
    if (bevel < .51) return 0xf19b66
  }
  return 0
}
