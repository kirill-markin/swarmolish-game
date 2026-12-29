import type { Panel } from './unit-relief.ts'
import { surfaceSize, surfaceTop } from '../src/rendering/macro-unit-layout.ts'

// The small cuts follow the larger drawn planes. Each recipe wraps in both
// directions so one continuous swatch can cross several neighbouring panels.
const surface: Record<Panel, number> = {
  steel: 0, mail: 0, brass: 0, stone: 0, shell: 0, talon: 0, spine: 0,
  drape: 1, sleeve: 1, fold: 1, straw: 1, leather: 1, boot: 1,
  scale: 2, brow: 2, membrane: 2, muscle: 2, knuckle: 2,
  timber: 3, mane: 3, coat: 3, locks: 3, pinion: 3,
  cheek: 4, fire: 5,
}

export function grain(panel: Panel) {
  return surface[panel]
}

function chisel(index: number, x: number, y: number) {
  const tau = 2*Math.PI/surfaceSize
  const wave = Math.sin(tau*x), sweep = Math.cos(tau*y)
  const dx = Math.cos(tau*(2*y-x)), dy = Math.sin(tau*(x+3*y))
  if (index === 0) {
    // Reflected sky and opposing pairs of nicks on polished surfaces.
    const u = (x+y+12*wave+5*dx+256)%256
    const v = (y-x+23*sweep+512)%256
    if (u<4 || u>13 && u<15 || u>19 && u<28 || u>147 && u<150) return 3
    if (u<36 || u>101 && u<147 || u>202 && u<216) return 1
    if (u>38 && u<49 || u>150 && u<180) return -1
    const cut = (v+12*wave)%64
    const length = Math.sin(tau*(x+y)*3)+sweep
    if (length>0 && Math.abs(cut-22)<length*3) return cut>22 ? 4 : -5
    if (length>.7 && cut>30 && cut<33) return -3
  } else if (index === 1) {
    // Raised warp with a slub where the yarn passes over two strands.
    const u = (x+y+12*wave+19*sweep+512)%32
    const v = (y-x+9*dx+512)%64
    const thread = (u+2*dy)%16
    if ((v>32) === (u>16)) {
      if (thread<2 || thread>13) return -2
      if (thread<6) return 2
      if (v>15 && v<23 && thread<11) return 3
    } else {
      if (v%32<4) return -3
      if (v%32<9) return 2
      if (thread<3) return -1
    }
    if (wave+dy>.9) return 1
  } else if (index === 2) {
    const row = y+9*wave+6*dy+256
    const u = Math.abs((x+14*sweep+32*Math.floor(row/64)+256)%64-32)
    const v = row%64+u*u*.025
    if (v>53 && v<57) return -4
    if (v>47 && v<=53 && u<22) return 3
    if (v>57 || v<16) return -1
    if (u>23 || v>43 || wave+dx<-.9) return 0
    if (u<5 && v<34) return 2
    if (u<16 && v<38) return 1
  } else if (index === 3) {
    // Split locks curl together before tapering to individual tips.
    const band = x-y+21*sweep+12*wave+5*dy+512
    const u = band%32, v = (y+15*wave+7*dx+256)%128
    const w = Math.sin(v*Math.PI/128)
    if (u<w*4) return -4
    if (u<8*w) return 4
    if (u>31-w*5 && v<81) return -2
    if (u>12 && u<12+3*w && v>48) return 2
    if (band%64>36 && v<90) return 1
  } else if (index === 4) {
    const fold = Math.sin(tau*(2*y+21*wave))+dx*.32
    if (fold>.68) return 1
    if (fold<-.82) return -1
    for (const [cx,cy,r] of [[43,84,7],[59,71,3],[87,96,5],[175,186,4],[207,165,6],[128,42,3]]) {
      if ((x-cx)**2+(y-cy)**2<r*r) return y>cy+r*.5 ? 2 : -3
    }
  } else {
    const glow = Math.sin(tau*(3*y+34*wave))+Math.cos(tau*(x*3+29*sweep))
    if (glow>1.3) return 6
    if (glow>.84) return 3
    if (glow<-.7) return -3
    if (glow<-.5) return 4
  }
  return 0
}

export function paintSurfaces(ctx: OffscreenCanvasRenderingContext2D) {
  const n = surfaceSize
  for (let i=0;i<6;i++) {
    const tile = ctx.createImageData(n,n)
    for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
      const relief = chisel(i,x,y)
      const p = (y*n+x)*4
      tile.data.set(relief>0 ? [255,238,203] : [44,12,43],p)
      tile.data[p+3] = 12*Math.abs(relief)
    }
    ctx.putImageData(tile,i*n,surfaceTop)
  }
}
