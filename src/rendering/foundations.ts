import type { Race } from '../content/races.ts'
import type { SiteRecipe } from '../content/building-art.ts'
import type { MaterialRecipe } from '../content/materials.ts'
import type { Prop } from '../generation/neighborhood.ts'
import humans from '../generated/humans-foundations.json' with { type: 'json' }
import demons from '../generated/demons-foundations.json' with { type: 'json' }
import basalt from '../generated/basalt-depth.json' with { type: 'json' }
import { contactOffset, profileColumns } from './contact-profile.ts'
import { sailTiles, siteFrameWidth } from './sheet.ts'
import { closeBatch } from './close-art.ts'

const profiles: number[][] = []
function index(table: Record<string, number[]>) {
  const ids = new Map<string, number>()
  for (const [name, points] of Object.entries(table)) ids.set(name, profiles.push(points) - 1)
  return ids
}
const buildings = { humans: index(humans), demons: index(demons) }
const rocks = index(basalt)
const fronts = profiles.map(points => {
  let front = -Infinity
  for (let i = 1; i < points.length; i += 2) front = Math.max(front, points[i])
  return front / 4
})

// Small effects attached to the facade must clear their own masonry.
export function frontOffset(id: number) {
  return fronts[id]
}

export function profilePoints(id: number): readonly number[] {
  return profiles[id]
}

export function buildingProfile(race: Race, kind: SiteRecipe | 'keep', art: MaterialRecipe) {
  const table = buildings[race]
  return table.get(kind) ?? table.get(kind + '-' + art)!
}

export function propProfile(race: Race, { kind, variant }: Prop) {
  return buildings[race].get((variant ?? 0) % 2 ? kind + '-reverse' : kind)!
}

export function basaltProfile(u: number, v: number) {
  return rocks.get(v + ',' + u)
}

// The sails occupy a narrower, off-center window of the mill's foundation.
function millSails(art: MaterialRecipe) {
  const points = profiles[buildingProfile('humans', 'mill', art)]
  const left = (siteFrameWidth - sailTiles.size) / 2 + sailTiles.dx
  const right = left + sailTiles.size
  const crop = [0, contactOffset(points, left) * 4]
  for (let i = 0; i < points.length; i += 2) {
    if (points[i] > left && points[i] < right) crop.push(points[i] - left, points[i + 1])
  }
  crop.push(sailTiles.size, contactOffset(points, right) * 4)
  return profiles.push(crop) - 1
}
const sails = { wood: millSails('wood'), stone: millSails('stone') }
export function sailProfile(art: MaterialRecipe) {
  return sails[art]
}

// One row per shared shape. Repeat the final vertex to collapse unused triangles.
export function uploadFoundations(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const slot = closeBatch + 5
  const data = new Float32Array(profiles.length * profileColumns * 2)
  for (const [row, points] of profiles.entries()) {
    if (points.length > profileColumns * 2) throw new RangeError('Foundation exceeds vertex budget: ' + row)
    for (let i = 0; i < profileColumns; i++) {
      const j = Math.min(points.length - 2, i * 2)
      const k = (row * profileColumns + i) * 2
      data[k] = points[j]
      data[k + 1] = points[j + 1] / 4
    }
  }
  gl.activeTexture(gl.TEXTURE0 + slot)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, profileColumns, profiles.length, 0, gl.RG, gl.FLOAT, data)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.uniform1i(gl.getUniformLocation(program, 'foundations'), slot)
  gl.activeTexture(gl.TEXTURE0)
}
