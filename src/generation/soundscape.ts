import { clearingGrove } from './opening-level.ts'
import { settlement } from './settlement-size.ts'
import type { GeneratedWorld } from './world-network.ts'
import { unitInterval } from './world-relief.ts'

export type Soundscape = { forest: number, town: number, mountain: number, sea: number, water: number, inferno: number }
export type ListeningArea = { x: number, y: number, width: number, height: number }

export function soundscape(world: GeneratedWorld, area: ListeningArea): Soundscape {
  const scene = { forest: 0, town: 0, mountain: 0, sea: 0, water: 0, inferno: 0 }
  const { relief, impacts } = world
  for (let row = -1; row <= 1; row++) {
    for (let col = -1; col <= 1; col++) {
      const x = area.x + col * area.width / 3, y = area.y + row * area.height / 3
      const weight = (2 - Math.abs(col)) * (2 - Math.abs(row)) / 16
      const scar = impacts.at(x, y, 0)
      if (scar) {
        if (scar.spell === 'moonfall') scene.water += weight
        else scene.inferno += weight
        continue
      }
      if ((x / clearingGrove.width) ** 2 + (y / clearingGrove.height) ** 2 < 1) {
        scene.forest += weight * .6
        continue
      }
      const z = relief.elevation(x, y)
      if (world.water.wetness(x, y, z) > -5) {
        if (z < 0) scene.sea += weight
        else scene.water += weight
        continue
      }
      if (world.rockAt(x, y, 44)) {
        scene.mountain += weight
        continue
      }
      let town = 0
      for (const { a } of world.towns(x, y)) {
        if ((a.x === 0 && a.y === 0) || impacts.at(a.x, a.y, 0)) continue
        const edge = Math.hypot(a.x - x, a.y - y) - settlement(a.kind).footprint.radius
        town = Math.max(town, unitInterval(1 - edge / 240))
      }
      scene.town += weight * town
      const heat = relief.inferno(x, y)
      scene.inferno += weight * heat
      const cover = unitInterval(1.55 * relief.vegetation(x, y) + .52 * relief.moisture(x, y, z))
      scene.forest += weight * cover * (1 - town) * (1 - heat)
    }
  }
  const layers = (Object.keys(scene) as (keyof Soundscape)[]).sort((a, b) => scene[b] - scene[a])
  for (const layer of layers.slice(2)) scene[layer] = 0
  return scene
}
