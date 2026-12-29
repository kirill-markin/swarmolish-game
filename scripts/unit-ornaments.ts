import type { Race } from '../src/content/races.ts'
import type { UnitArt } from '../src/content/units.ts'
import type { Mark, Ornament } from '../src/rendering/macro-unit-layout.ts'
import { grain } from './unit-surfaces.ts'
import { anatomy, tailGuide } from './unit-anatomy.ts'
import { panels, type Panel } from './unit-relief.ts'

const pitch = 160
const angles = Array.from({length: 16}, (_,i) => [Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)])

// Classify the original colour planes, including the shadow ramp. Keep
// contrasting ink, isolated glints and gaps between fingers out of a plate.
export function ornaments(race: Race, art: UnitArt, column: number, eye: Mark, crown: Mark, chest: Mark, paw: Mark,
  image: Uint32Array, size: number, target: number) {
  const scale = size / pitch
  const demon = race === 'demons'
  const beast = demon && ['worker','fast','legendary','flier'].includes(art)
  const horse = !demon && (art === 'fast' || art === 'veteranGuard')
  const plume = horse && tailGuide(race,art,column)
  const lying = column >= 31 || column === 23
  const rear = [1,4,5,8,9,13,17,19,21,27,28,30,32].includes(column)
  // Check every texel used by the final resample. Erode the outer mask
  // slightly to leave room for rounding and the change of slope at the waist.
  const inside = new Uint8Array(pitch*pitch).fill(1)
  const k = target/pitch
  for (let j=0;j<target;j++) {
    const row = Math.floor((j+.5)*size/target)*size
    const y0 = Math.floor(j/k-.36), y1 = Math.floor((j+1)/k+.36)
    for (let i=0;i<target;i++) {
      if (image[row+Math.floor((i+.5)*size/target)]) continue
      const x0 = Math.floor(i/k-.36), x1 = Math.floor((i+1)/k+.36)
      for (let y=y0;y<=y1;y++) for (let x=x0;x<=x1;x++) inside[y*pitch+x] = 0
    }
  }
  function material(x: number, y: number, pixel: number): Panel | undefined {
    const r = pixel & 255, g = pixel >>> 8 & 255, b = pixel >>> 16 & 255
    if (!pixel || r+g+b < 110) return
    if (demon && art === 'archerElite' && y < eye[1]+3) {
      if (r>185 && g>80 && b<g*.57) return 'fire'
      if (Math.abs(x-80)<31) return 'steel'
    }
    // Keep the entire hair ramp together, including the pale ridges of
    // the veteran's tail and the copper highlights of the Warden's beard.
    if (plume && plume[0]>0 && Math.hypot(x-plume[0],y-plume[1])<24) {
      if (art==='veteranGuard' ? r>=g && b>=g-10 && r<210 : r>g*1.14 && b<g*.85) return 'mane'
    }
    if (horse && art==='veteranGuard' && y>68 && r<115 && b>g && b<120) return 'mane'
    if (!demon && art==='infantryVeteran' && !rear && y>eye[1]+2 && y<eye[1]+19 &&
        Math.abs(x-eye[0])<23 && r>g*1.35 && g>b && g<148) return 'locks'
    if (horse && y > (lying ? 79 : 68) && r>g*1.14 && b<g*.85) return 'coat'
    if (r > 182 && g > 96 && b < g*.52) {
      if (!demon && art === 'worker' && y < eye[1]+4) return 'straw'
      return 'brass'
    }
    if (demon) {
      if (r > 164 && g > r*.53 && b > 65 && g > b*1.08) return y > 88 ? 'talon' : 'spine'
      if (g > r || g > b*1.3 && g*1.4 > r) return 'drape'
      if (art === 'flier' && (y < 74 || lying && y < 102) && (x < 65 || x > 97)) return 'membrane'
      if (r > g*1.6 && r > b*1.38) {
        if (beast || y >= 66 && y < 106) return 'muscle'
        return 'scale'
      }
      if (art === 'legendary' || art === 'engineer' && y < (lying ? 95 : 79)) return 'shell'
      if (art === 'archerElite') return 'steel'
      if (beast) return art === 'fast' ? 'coat' : 'scale'
      if (r > b*1.21) return y > 97 ? 'boot' : 'leather'
      if (y < (lying ? 96 : 56) && ['infantry','guard0','veteranGuard'].includes(art)) return 'mane'
      if (y < 74 && (art === 'medic' || art === 'archer')) return 'fold'
      return y > 106 ? 'boot' : r > b*1.03 ? 'drape' : 'mail'
    }
    if (art === 'legendary') return r > b*1.55 ? 'timber' : y > 96 ? 'stone' : 'steel'
    if (art === 'eliteGuard' && Math.abs(x-80)>20 && g>143 && y<85) return 'pinion'
    if (b > r*1.18 || g > r*1.08 || r > g*2 && r > 165) {
      if (art === 'archer' && y < eye[1]+11 && r > 165) return 'locks'
      return y < eye[1]-10 && art !== 'archer' ? 'pinion' : 'drape'
    }
    if (art === 'archerVeteran' && y < eye[1]+6 && r < 130) return 'locks'
    if (r < b*1.36) return y > 101 && r < 105 ? 'boot' : 'steel'
    if (!rear && Math.hypot(x-eye[0],y-eye[1]) < 15 && r > 160 && g>88) return 'cheek'
    if (r > 186 && g > 122) return y < eye[1] && art !== 'medic' ? 'straw' : 'sleeve'
    if (y < eye[1]+17 && art !== 'engineer') return 'locks'
    return y > 97 ? 'boot' : 'leather'
  }
  const field = new Uint8Array(pitch*pitch)
  const depth = new Uint8Array(field.length)
  for (let y=1;y<159;y++) for (let x=1;x<159;x++) {
    const p = y*pitch+x
    const color = image[Math.floor(y*scale)*size+Math.floor(x*scale)]
    const kind = material(x,y,color)
    if (!kind) continue
    field[p] = panels.indexOf(kind)+1
    depth[p] = 1+Math.min(depth[p-1],depth[p-pitch])
  }
  // Only fully opaque squares are eligible for the continuous fine layer.
  // Store horizontal runs in study coordinates, two characters per run.
  const surface: string[] = []
  for (let y=0;y<pitch;y++) {
    let line = '', start = 0, last = -1
    for (let x=0;x<=pitch;x++) {
      const p = y*pitch+x
      const panel = field[p]
      const current = panel && inside[p] ? grain(panels[panel-1]) : -1
      if (current === last) continue
      if (last>=0) line += String.fromCharCode(48+start,48+(x-start)*6+last)
      start = x
      last = current
    }
    surface.push(line)
  }
  const candidates: number[][] = []
  for (let p=field.length-pitch-1;p>=pitch;p--) {
    if (!field[p]) continue
    const d = depth[p] = Math.min(depth[p],1+depth[p+1],1+depth[p+pitch])
    if (d>=2) (candidates[d] ??= []).push(p)
  }
  function fit(x: number,y: number): Mark | undefined {
    let best = Infinity
    let out: Mark | undefined
    for (let j=Math.round(y)-8;j<=y+8;j++) for (let i=Math.round(x)-8;i<=x+8;i++) {
      const d = depth[j*pitch+i]
      const cost = (i-x)**2+(j-y)**2 - Math.min(7,d)*5
      if (d>=2 && inside[j*pitch+i] && cost < best) {
        best = cost
        out = [i,j]
      }
    }
    return out
  }
  // A rounded silhouette guide can fall off a boot or into a gap between
  // strands. Project in the final mask, leaving registered interiors alone.
  function interior(mark: Mark): Mark {
    const [x,y] = mark
    if (inside[y*pitch+x]) return mark
    const near = fit(x,y)
    if (near) return near
    let best = Infinity, hit = -1
    for (let p=0;p<inside.length;p++) {
      if (!inside[p] || !field[p]) continue
      const distance = (x-p%pitch)**2+(y-Math.floor(p/pitch))**2
      if (distance<best) {
        best = distance
        hit = p
      }
    }
    if (hit<0) throw new RangeError(`Missing interior for ${race} ${art} pose ${column}`)
    return [hit%pitch,Math.floor(hit/pitch)]
  }
  const guides = anatomy(race,art,column,eye,chest,interior(paw),fit)
  const foot = interior(guides.paw)
  const [sx,sy,visible] = guides.body.shoulder
  const plate = !demon && art==='guard0' && visible
  const occupied = new Uint8Array(field.length)
  const parts: Ornament[] = []
  // Grow along a material's local axes. Width, pitch and angle come from
  // the drawing so a single lock can follow a bent arm or a swept plume.
  function lay(x: number, y: number) {
    const p = y*pitch+x
    if (occupied[p] || !field[p] || !inside[p]) return
    const kind = field[p]
    // Reserve the plate for a single band, even if a small adjacent
    // patch of steel could accommodate another rivet or a row of mail.
    const distance = (x-sx)**2+(y-sy)**2
    if (plate && distance>0 && distance<100 && panels[kind-1]==='steel') return
    const reach = angles.map(([u,v]) => {
      for (let n=1;n<22;n++) {
        const q = Math.round(y+v*n)*pitch+Math.round(x+u*n)
        if (q<0 || q>=field.length || !depth[q] || field[q] !== kind && n>1 || occupied[q]===2) return n
      }
      return 22
    })
    let score = 0, rx = 0, ry = 0, tilt = 0
    for (let i=-3;i<=4;i++) {
      const span = (k: number) => Math.min(reach[(i+k+16)%16],reach[(i+k+24)%16])
      const a = Math.min(span(0),span(1)*1.25,span(-1)*1.25)
      const b = Math.min(span(4),span(3)*1.25,span(5)*1.25)
      const area = a*b*(1-Math.abs(i)*.055)
      if (area>score) {
        score = area
        rx = Math.round(a)
        ry = Math.round(b)
        tilt = i
      }
    }
    if (score<12 || Math.min(rx,ry)<2) return
    const [u,v] = angles[(tilt+16)%16]
    const radius = Math.max(rx,ry)
    let limit = 1
    for (let j=-radius;j<radius;j++) for (let i=-radius;i<radius;i++) {
      if (inside[p+j*pitch+i]) continue
      const horizontal = Math.max(0,Math.abs((i+.5)*u+(j+.5)*v)-.71)
      const vertical = Math.max(0,Math.abs((j+.5)*u-(i+.5)*v)-.71)
      limit = Math.min(limit,(horizontal/rx)**2+(vertical/ry)**2)
    }
    if (limit<.30) return
    rx = Math.floor(rx*Math.sqrt(limit)*10)/10
    ry = Math.floor(ry*Math.sqrt(limit)*10)/10
    for (let j=-radius;j<=radius;j++) for (let i=-radius;i<=radius;i++) {
      const r = ((i*u+j*v)/rx)**2+((j*u-i*v)/ry)**2
      if (r<1.08) occupied[p+j*pitch+i] = r<.25 ? 2 : 1
    }
    let panel = panels[kind-1]
    if (panel === 'muscle') {
      if (guides.body.tail[2] && Math.hypot(x-guides.body.tail[0],y-guides.body.tail[1])<12) panel = 'scale'
      else if (Math.hypot(x-guides.paw[0],y-guides.paw[1])<10 || !beast && y>85) panel = 'knuckle'
      else if (Math.hypot(x-eye[0],y-eye[1])<13) panel = 'brow'
      else if (y<70 || radius<6) panel = 'scale'
    }
    if (panel === 'steel' && y>eye[1]+18 && radius<7) panel = 'mail'
    if (panel === 'brass' && (demon || radius<8)) panel = 'spine'
    if (panel === 'drape' && radius<9) panel = 'fold'
    if ((panel === 'steel' || panel === 'boot' || panel === 'leather') &&
        (radius<6 || parts.some(([cx,cy,,,,index]) => index === panels.indexOf(panel) && Math.hypot(cx-x,cy-y)<21))) {
      panel = panel === 'steel' ? 'spine' : 'fold'
    }
    if (plate && distance===0) panel = 'steel'
    parts.push([x,y,rx,ry,tilt,panels.indexOf(panel)])
  }
  for (const [x,y,shown] of Object.values(guides.body)) if (shown) lay(x,y)
  lay(...foot)
  const other = guides.mirroredBody?.paw
  if (other?.[2]) lay(other[0],other[1])
  for (const bucket of candidates.reverse()) {
    if (!bucket) continue
    for (const p of bucket) {
      if (parts.length>=104) break
      lay(p%pitch,Math.floor(p/pitch))
    }
  }
  return { ...guides, paw: foot, crown: interior(crown), chest: interior(chest), surface, ornaments: parts }
}
