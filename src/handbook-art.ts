import type { BuildingSpec } from './content/buildings.ts'
import { ground } from './content/ground.ts'
import type { MaterialRecipe } from './content/materials.ts'
import type { Race } from './content/races.ts'
import demons from './generated/demons.webp.ts'
import humans from './generated/humans.webp.ts'
import terrain from './generated/handbook-terrain.webp.ts'
import wizard from './generated/wizard-close.webp.ts'
import { groveCrop, residentCrop } from './handbook-sprites.ts'
import { terrainSize, terrainSurfaces } from './handbook-terrain.ts'
import type { WorldArt } from './handbook-world.ts'
import { gatePanel } from './rendering/city-art.ts'
import { architectureIndex } from './rendering/close-architecture.ts'
import { damageStage } from './rendering/damage.ts'
import { createDefenses } from './rendering/defenses.ts'
import { fortPoses } from './rendering/fort-art.ts'
import { siteSails } from './rendering/sheet.ts'
import { collapseFrame, standingFrame } from './rendering/site-art.ts'
import { closeScale, unitPageWidth } from './rendering/unit-sheet.ts'
import { wizardFrame } from './rendering/wizard-frame.ts'
import type { BuildingCondition, Level } from './world.ts'

type Building = {
  race: Race, recipe: BuildingSpec['art'], material: MaterialRecipe
  condition?: { hp: number, maxHp: number }
}
type Defense = { level: Level, state: BuildingCondition, index: number }
export type HandbookArt = Building | Defense | WorldArt | 'wizard'
type Layer = { x: number, y: number, u: number, v: number, depth?: number }
export const iconSize = 28

function buildingLayers({ race, recipe, material, condition }: Building): Layer[] {
  if (recipe === 'gate' || recipe === 'rampart') {
    const gate = recipe === 'gate'
    const face = fortPoses(material, gate ? 9 : 0)[0]
    return [...(gate ? [{ x: 0, y: 0, ...gatePanel(1, 0) }] : []), { x: 0, y: 0, ...face }]
  }
  const stage = condition ? damageStage(condition.hp, condition.maxHp) : 0
  const { u, v, w, top } = condition?.hp === 0 ? collapseFrame(recipe, material, Infinity) : standingFrame(recipe, material, stage)
  const layers = [{ x: -w / 2, y: -top, u, v }]
  const sails = siteSails(recipe, race)
  if (sails && stage < 3) {
    layers.push({ x: sails.dx - sails.size / 2, y: sails.dy - sails.size / 2, u: sails.u, v: sails.v })
  }
  return layers
}

// Keep the inspected section's angle, posts, door and damage in sync with the battlefield.
function defenseLayers({ level, state, index }: Defense) {
  const layers: Layer[] = []
  createDefenses(level).draw(undefined, state, 0, true, () => {}, (target, x, y, u, v, _w, _h, depth) => {
    if (target === index) layers.push({ x, y, u, v, depth })
  })
  return layers.sort((a, b) => (a.depth ?? -Infinity) - (b.depth ?? -Infinity))
}

async function crops(art: HandbookArt, size: number) {
  if (art === 'wizard') {
    const { default: frames } = await import('./generated/wizard-close.json')
    const start = wizardFrame.initialFacing * 6
    const [u, v, left, top, right, bottom] = frames.slice(start, start + 6)
    return [{ x: 0, y: 0, u, v, w: right - left, h: bottom - top, url: wizard }]
  }
  if ('kind' in art) {
    if (art.kind === 'resident') return [await residentCrop(art.race)]
    if (art.kind === 'ground') {
      if (art.ground === ground.tree || art.ground === ground.needle) {
        const variant = 'variant' in art ? art.variant : 21
        const tree = 'pine' in art && art.pine ? 'pine' : 'oak'
        return [await groveCrop(art.ground === ground.needle ? 'basalt' : tree, variant)]
      }
      const u = terrainSurfaces.indexOf(art.ground) * terrainSize
      return [{ x: 0, y: 0, u, v: 0, w: terrainSize, h: terrainSize, url: terrain }]
    }
    if ('variant' in art) return [await groveCrop(art.prop, art.variant)]
  }
  const race = 'level' in art ? art.level.race : art.race
  const { tiles, ready } = architectureIndex(race)
  const layers = 'level' in art ? defenseLayers(art)
    : 'prop' in art ? [{ x: 0, y: 0, u: art.u, v: art.v }] : buildingLayers(art)
  await ready
  return layers.map(({ x, y, u, v }) => {
    const tile = tiles.get(v * unitPageWidth + u)
    if (!tile) throw new RangeError(`Missing handbook illustration at ${u},${v}`)
    const { page, index, left, top, right, bottom } = tile
    // The full index shares two scenery sheets instead of loading a close-up page per building.
    if (size <= iconSize) {
      const dx = Math.floor(left), dy = Math.floor(top)
      return {
        x: x + dx, y: y + dy, w: Math.ceil(right) - dx, h: Math.ceil(bottom) - dy,
        url: { humans, demons }[race], u: u + dx, v: v + dy,
      }
    }
    return {
      x: (x + left) * closeScale, y: (y + top) * closeScale,
      w: (right - left) * closeScale, h: (bottom - top) * closeScale,
      url: page.url, u: page.frames[index * 6], v: page.frames[index * 6 + 1],
    }
  })
}

export function illustrate(figure: HTMLElement, art: HandbookArt) {
  return draw(figure, art, 112)
}

export function illustrateIcon(figure: HTMLElement, art: HandbookArt) {
  return draw(figure, art, iconSize)
}

export async function illustrationStyles(art: HandbookArt, size: number) {
  const layers = await crops(art, size)
  if (!layers.length) throw new RangeError('No sprites for the inspected defense')
  const left = Math.min(...layers.map(layer => layer.x)), top = Math.min(...layers.map(layer => layer.y))
  const width = Math.max(...layers.map(layer => layer.x + layer.w)) - left
  const height = Math.max(...layers.map(layer => layer.y + layer.h)) - top
  const scale = Math.min(1, size / Math.max(width, height))
  return layers.map(({ x, y, w, h, url, u, v }) => {
    const dx = (x - left - width / 2) * scale, dy = (y - top - height / 2) * scale
    return `width:${w}px;height:${h}px;background:url("${url}") -${u}px -${v}px no-repeat;
      transform:translate(${dx}px,${dy}px) scale(${scale})`
  })
}

async function draw(figure: HTMLElement, art: HandbookArt, size: number) {
  const styles = await illustrationStyles(art, size)
  if (!figure.isConnected) return
  for (const style of styles) {
    const element = document.createElement('span')
    element.style.cssText = style
    figure.append(element)
  }
}
