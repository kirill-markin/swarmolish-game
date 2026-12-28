import { races } from './content/races.ts'
import { emblem } from './emblems.ts'
import { locations, type Location } from './generation/campaign.ts'
import { generateLevel } from './generation/level.ts'
import { marker, paintRegion } from './rendering/campaign.ts'
import type { Level } from './world.ts'
import './campaign.css'

const regions = document.querySelector<HTMLElement>('#regions')!
const title = document.querySelector('#campaign-title')!
const instruction = document.querySelector('#destination')!

function scout(level: Level) {
  const { buildings, name } = races[level.race]
  const side = (x: number) => x < 0 ? 'West' : 'East'
  if (level.number === 2) {
    return side(level.guards[0].x) + ' guard · ' + (level.towers[0].kind === 'mill' ? 'Mill' : 'House')
  }
  if (level.fort) return name + ' · ' + side(level.fort.gate.x) + ' gate'
  const feature = level.towers.find(t => t.kind && ['arsenal', 'workshop', 'barracks', 'hospital'].includes(t.kind))
  if (feature?.kind) return name + ' · ' + buildings[feature.kind]
  if (level.guards.length) return name + ' · ' + side(level.guards[0].x) + ' guard'
  return name + ' · ' + level.buildings.length + ' keeps'
}

export function showMap(run: number, trail: readonly Location[], choose: (site: Location, battle: Level) => void) {
  const current = trail.at(-1)!
  const next = current.number + 1
  title.textContent = 'Victory! Level ' + current.number
  instruction.textContent = Number.isSafeInteger(next) ? 'Choose a destination for level ' + next : 'Last level reached'
  regions.replaceChildren()

  function region(number: number, cleared?: Location) {
    const sites = locations(run, number)
    const row = document.createElement('div')
    row.className = 'region'
    if (number > next) row.classList.add('distant')
    row.append(paintRegion(run, sites, cleared?.seed, number === trail[0].number))
    for (const site of sites) {
      const won = cleared?.seed === site.seed
      const spot = document.createElement(number === next ? 'button' : 'div')
      spot.className = 'location'
      spot.style.left = site.x + '%'
      spot.style.top = site.y + '%'
      spot.append(marker(won ? cleared : site, won))
      const label = document.createElement('span')
      label.textContent = site.name
      spot.append(label)
      if (number === next) {
        const battle = generateLevel(site.seed, number)
        const info = document.createElement('small')
        info.textContent = scout(battle)
        label.append(info)
        spot.dataset.seed = String(site.seed)
        spot.onclick = () => choose(site, battle)
      } else {
        label.prepend(number + ' · ')
        if (won) {
          spot.classList.add('captured')
          spot.ariaLabel = 'Cleared ' + label.textContent
          label.insertAdjacentHTML('afterbegin', emblem('owned'))
        } else if (cleared) spot.classList.add('bypassed')
        else label.insertAdjacentHTML('afterbegin', emblem('locked'))
      }
      row.append(spot)
    }
    regions.append(row)
  }

  if (Number.isSafeInteger(next + 1)) region(next + 1)
  if (Number.isSafeInteger(next)) region(next)
  let index = trail.length
  function history() {
    const end = Math.max(0, index - 6)
    while (index > end) {
      const site = trail[--index]
      region(site.number, site)
    }
    if (index) {
      const earlier = document.createElement('button')
      earlier.className = 'panel earlier'
      earlier.textContent = 'Earlier battles'
      earlier.onclick = () => {
        earlier.remove()
        history()
      }
      regions.append(earlier)
    }
  }
  history()
  regions.scrollTop = 0
}
