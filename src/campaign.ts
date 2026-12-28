import { lands, races } from './content/races.ts'
import { frontier, rowHeight, spacing, type Kingdom, type Location } from './generation/campaign.ts'
import { bindAtlas, type AtlasView } from './input/atlas.ts'
import { landscape, marker, routes } from './rendering/campaign.ts'
import './campaign.css'

export const campaign = document.querySelector<HTMLElement>('#campaign')!
const surface = campaign.querySelector<HTMLElement>('#atlas')!
const plane = campaign.querySelector<HTMLElement>('#plane')!
const terrain = campaign.querySelector('#lands')!
const roads = campaign.querySelector('#roads')!
const settlements = campaign.querySelector('#settlements')!
const status = campaign.querySelector('#territory')!
const prompt = campaign.querySelector('#mission')!
const summary = campaign.querySelector<HTMLElement>('#scout')!

export function bindCampaign(world: Kingdom, owned: ReadonlyMap<number, Location>, choose: (site: Location) => void) {
  const tiles = landscape(world)
  const buttons = new Map<number, HTMLButtonElement>()
  let bounds = ''
  let edge = frontier(world, owned)

  function spot(site: Location) {
    const taken = owned.has(site.id)
    const open = edge.targets.has(site.id)
    const button = document.createElement('button')
    button.className = 'location ' + (taken ? 'captured' : open ? 'reachable' : 'remote')
    button.style.left = site.x + 'px'
    button.style.top = site.y + 'px'
    button.dataset.site = String(site.id)
    button.dataset.difficulty = String(site.difficulty)
    const state = taken ? 'In your kingdom' : open ? 'Attack' : edge.required.length ? 'Secure both outposts first' : 'Capture a neighbor by road'
    const detail = site.name + ' · Difficulty ' + site.difficulty + ' · ' + races[site.race].name + ' · ' + lands[site.biome]
    button.ariaLabel = detail + ' · ' + state
    if (!open) {
      button.ariaDisabled = 'true'
      button.tabIndex = -1
    }
    const label = document.createElement('span')
    label.innerHTML = `<strong>${site.difficulty}</strong><span>${site.name}</span>`
    button.append(marker(site, taken), label)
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
      if (rect.left < 0 || rect.top < 80 || rect.right > innerWidth || rect.bottom > innerHeight - 80) focus(site)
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

  function draw({ x, y, zoom }: AtlasView) {
    if (campaign.hidden) return
    plane.style.transform = `scale(${zoom}) translate(${-x}px, ${-y}px)`
    plane.style.setProperty('--pin', String(Math.min(1, 2.4 / zoom)))
    plane.classList.toggle('overview', zoom < 1.65)
    const halfWidth = innerWidth / (2 * zoom), halfHeight = innerHeight / (2 * zoom)
    const west = Math.floor((x - halfWidth) / spacing) - 1
    const east = Math.ceil((x + halfWidth) / spacing) + 1
    const north = Math.floor((y - halfHeight) / rowHeight) - 1
    const south = Math.ceil((y + halfHeight) / rowHeight) + 1
    const key = [west, east, north, south].join(',')
    if (key === bounds) return
    bounds = key
    terrain.replaceChildren(...tiles(west * spacing, north * rowHeight, east * spacing, south * rowHeight))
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
    roads.innerHTML = routes(world, sites, owned, edge.targets)
  }

  surface.addEventListener('pointerdown', () => { summary.hidden = true })
  const focus = bindAtlas(surface, draw)
  return (last: Location) => {
    campaign.hidden = false
    edge = frontier(world, owned)
    status.textContent = owned.size + (owned.size === 1 ? ' settlement' : ' settlements')
    prompt.textContent = edge.required.length
      ? 'Secure both outposts · ' + (2 - edge.required.length) + '/2'
      : 'Follow a gold road to expand'
    summary.hidden = true
    bounds = ''
    buttons.clear()
    settlements.replaceChildren()
    focus(edge.required.length ? world.capital : last)
    surface.focus({ preventScroll: true })
  }
}
