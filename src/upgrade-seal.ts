import { unitCatalogs } from './content/units.ts'
import type { Race } from './content/races.ts'
import wizard from './generated/wizard-close.webp.ts'
import { closeScale, starterFrames } from './rendering/unit-sheet.ts'
import { wizardFrame } from './rendering/wizard-frame.ts'
import { width, height, sectorAngle, sectors } from './upgrade-layout.ts'

function unknownSector(angle: number) {
  return `<g transform="rotate(${angle})">
    <path class="dormant" d="M0 0V-598"/>
    <g class="stardust">
      <path d="M-704 -1710L-400 -1170 0 -598 400 -1170 704 -1710M0 -598V-1900M-400 -1170L0 -1530 400 -1170"/>
      ${[-1, 1].map(side => `<circle cx="${side * 400}" cy="-1170" r="48"/>
        <circle cx="${side * 704}" cy="-1710" r="66"/>`).join('')}
      <circle cy="-1530" r="35"/>
      <path d="M0 -1990l76 90 -76 90 -76 -90Z"/>
    </g>
    <g class="unknown" transform="translate(0 -598) rotate(${-angle})">
      <circle r="115" stroke-dasharray="4 12"/>
      <path d="M0 -98 98 0 0 98 -98 0Z"/>
      <path d="M0 -80 80 0 0 80 -80 0Z"/>
      <text y="35" text-anchor="middle">?</text>
    </g>
  </g>`
}

async function sharpen(pose: HTMLCanvasElement) {
  const image = new Image()
  image.src = wizard
  const [{ default: frames }] = await Promise.all([import('./generated/wizard-close.json'), image.decode()])
  const index = wizardFrame.initialFacing * 6
  const [u, v, left, top, right, bottom] = frames.slice(index, index + 6)
  const w = right - left, h = bottom - top
  pose.width = wizardFrame.width * closeScale
  pose.height = wizardFrame.height * closeScale
  pose.getContext('2d')!.drawImage(image, u, v, w, h, left, top, w, h)
}

export function seal(race: Race, starter: ImageBitmap) {
  const { wizardU, height: top } = starterFrames(unitCatalogs[race])
  const { width: w, height: h } = wizardFrame
  const pose = document.createElement('canvas')
  pose.width = w
  pose.height = h
  pose.getContext('2d')!.drawImage(starter, wizardU, top, w, h, 0, 0, w, h)
  void sharpen(pose).catch(reason => console.warn('Cannot load the close-up wizard for Upgrades.', { reason }))
  const hub = document.createElement('div')
  hub.className = 'constellation'
  hub.ariaHidden = 'true'
  hub.innerHTML = `<svg viewBox="0 0 ${width} ${height}">
    <defs>
      <marker id="route-tip" markerWidth="17" markerHeight="17" refX="8" refY="8" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M1 0 17 8 1 16 6 8Z" fill="context-stroke" stroke="none"/>
      </marker>
    </defs>
    <g transform="translate(${width / 2} ${height / 2})">
      ${sectors.map((faction, index) => faction ? '' : unknownSector(index * sectorAngle)).join('')}
      <g class="halo" transform="scale(1.5)">
        <circle r="235" stroke-dasharray="2 12"/><circle r="211"/><circle r="199"/>
        ${Array.from({ length: 16 }, (_, i) => `<path class="jewel" transform="rotate(${i * 22.5})" d="M0 189l9 16 -9 16 -9 -16Z"/>`).join('')}
      </g>
    </g>
  </svg><div class="player-seal"></div>`
  hub.querySelector('.player-seal')!.append(pose)
  return hub
}
