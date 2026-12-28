import { biomeFor } from './content/biomes.ts'
import type { PlayerColor } from './content/player-color.ts'
import { races } from './content/races.ts'
import { frontier, rowHeight, spacing, type Kingdom, type Location } from './generation/campaign.ts'
import { bindAtlas, type AtlasView } from './input/atlas.ts'
import { landscape } from './rendering/atlas.ts'
import { marker, routes } from './rendering/campaign.ts'
import { projection, type Point } from './world.ts'
import type { Calm } from './warm-up.ts'
import './campaign.css'

const campaign = document.querySelector<HTMLElement>('#campaign')!
const surface = campaign.querySelector<HTMLElement>('#atlas')!
const plane = campaign.querySelector<HTMLElement>('#plane')!
const terrain = campaign.querySelector('#lands')!
const roads = campaign.querySelector('#roads')!
const settlements = campaign.querySelector('#settlements')!
const status = document.querySelector<HTMLElement>('#territory')!
const prompt = document.querySelector('#mission')!
const summary = campaign.querySelector<HTMLElement>('#scout')!
const tools = campaign.querySelector<HTMLElement>('.map-tools')!
const replay = campaign.querySelector<HTMLElement>('#replay')!

export type WorldMap = Readonly<{
  show: (last: Location) => void
  // Gets the land, roads and settlement icons ready that show(last) will need once this territory is owned.
  // Call it while the map is out of view. The land is done when it is painted or another view replaces it.
  prepare: (last: Location, territory: ReadonlyMap<number, Location>, calm: Calm) => Promise<void>
  // Takes effect after the tile in progress. Showing the map resumes painting.
  pausePainting: () => void
  resumePainting: () => void
}>

export function bindCampaign(world: Kingdom, owned: ReadonlyMap<number, Location>, color: PlayerColor, choose: (site: Location) => void): WorldMap {
  const tiles = landscape(terrain, world.seed)
  const buttons = new Map<number, HTMLButtonElement>()
  let bounds = ''
  let targets = frontier(world, owned)
  surface.style.setProperty('--player-color', color)
  status.style.color = color

  function spot(site: Location) {
    const taken = owned.has(site.id)
    const open = targets.has(site.id)
    const button = document.createElement('button')
    button.className = 'location ' + (taken ? 'captured' : open ? 'reachable' : 'remote')
    button.style.left = site.x + 'px'
    button.style.top = site.y * projection + 'px'
    button.dataset.site = String(site.id)
    button.dataset.difficulty = String(site.difficulty)
    const state = taken ? 'In your kingdom' : open ? 'Attack' : 'Capture a neighbor by road'
    const detail = site.name + ' · ' + site.kind + ' · Difficulty ' + site.difficulty + ' · ' + races[site.race].name + ' · ' + biomeFor(site.biome).name
    button.ariaLabel = detail + ' · ' + state
    if (!open) {
      button.ariaDisabled = 'true'
      button.tabIndex = -1
    }
    const label = document.createElement('span')
    label.innerHTML = `<strong>${site.difficulty}</strong><span>${site.name}</span>`
    button.append(marker(site, taken ? color : undefined), label)
    const inspect = () => {
      summary.textContent = detail + ' · ' + state
      summary.hidden = false
    }
    button.onpointerenter = e => {
      if (!e.buttons && e.pointerType === 'mouse') inspect()
    }
    button.onfocus = () => {
      if (!button.matches(':focus-visible')) return
      const rect = button.getBoundingClientRect()
      if (rect.left < 0 || rect.top < 80 || rect.right > innerWidth || rect.bottom > innerHeight - 80) {
        focus({ x: site.x, y: site.y * projection })
      }
      inspect()
    }
    button.onblur = button.onpointerleave = () => { summary.hidden = true }
    button.onclick = () => {
      if (open) {
        summary.hidden = true
        choose(site)
      } else inspect()
    }
    return button
  }

  function requestTiles({ x, y, zoom }: AtlasView) {
    return tiles.request(x, y, innerWidth / (2 * zoom), innerHeight / (2 * zoom))
  }

  // The settlements in view and one more on each side.
  function cells({ x, y, zoom }: AtlasView) {
    const halfWidth = innerWidth / (2 * zoom), halfHeight = innerHeight / (2 * zoom)
    return {
      west: Math.floor((x - halfWidth) / spacing) - 1,
      east: Math.ceil((x + halfWidth) / spacing) + 1,
      north: Math.floor((y - halfHeight) / (rowHeight * projection)) - 1,
      south: Math.ceil((y + halfHeight) / (rowHeight * projection)) + 1,
    }
  }

  function draw(view: AtlasView) {
    if (campaign.hidden) return
    const { x, y, zoom } = view
    plane.style.transform = `scale(${zoom}) translate(${-x}px, ${-y}px)`
    plane.style.setProperty('--pin', String(Math.min(1, 2.4 / zoom)))
    plane.classList.toggle('overview', zoom < 1.65)
    const { west, east, north, south } = cells(view)
    const key = [west, east, north, south].join(',')
    if (key === bounds) return
    bounds = key
    requestTiles(view)
    const sites: Location[] = []
    const visible = new Set<number>()
    for (let row = north; row <= south; row++) {
      for (let col = west; col <= east; col++) {
        const site = world.at(col, row)
        sites.push(site)
        visible.add(site.id)
        if (!buttons.has(site.id)) {
          const button = spot(site)
          buttons.set(site.id, button)
          settlements.append(button)
        }
      }
    }
    for (const [id, button] of buttons) {
      if (!visible.has(id)) {
        if (button === document.activeElement) surface.focus({ preventScroll: true })
        button.remove()
        buttons.delete(id)
      }
    }
    roads.innerHTML = routes(world, sites, owned, targets, color)
  }

  surface.addEventListener('pointerdown', () => { summary.hidden = true })
  const { focus, frameOn } = bindAtlas(surface, draw)

  function nextTarget(territory: ReadonlyMap<number, Location>) {
    return world.trail.find(site => !territory.has(site.id))
  }

  function center(last: Location, next: Location | undefined): Point {
    return next ? { x: (last.x + next.x) / 2, y: (last.y + next.y) * projection / 2 }
      : { x: last.x, y: last.y * projection }
  }

  // Fills the caches behind draw(), one settlement at a time because a new road district takes a few milliseconds.
  async function prepareSettlements(view: AtlasView, territory: ReadonlyMap<number, Location>, calm: Calm) {
    const { west, east, north, south } = cells(view)
    for (let row = north; row <= south; row++) {
      for (let col = west; col <= east; col++) {
        await calm()
        const site = world.at(col, row)
        world.roads(site)
        marker(site, territory.has(site.id) ? color : undefined)
      }
    }
  }

  async function prepare(last: Location, territory: ReadonlyMap<number, Location>, calm: Calm) {
    const view = frameOn(center(last, nextTarget(territory)))
    await Promise.all([requestTiles(view), prepareSettlements(view, territory, calm)])
  }

  function show(last: Location) {
    const next = nextTarget(owned)
    requestTiles(frameOn(center(last, next)))
    tiles.resume()
    surface.hidden = tools.hidden = false
    replay.hidden = !owned.size
    targets = frontier(world, owned)
    status.textContent = owned.size + (owned.size === 1 ? ' settlement' : ' settlements')
    prompt.textContent = next ? 'Capture ' + next.name + ' · Difficulty ' + next.difficulty
      : 'Follow a gold road to expand'
    summary.hidden = true
    bounds = ''
    buttons.clear()
    settlements.replaceChildren()
    focus(center(last, next))
    surface.focus({ preventScroll: true })
  }

  return { show, prepare, pausePainting: tiles.pause, resumePainting: tiles.resume }
}
