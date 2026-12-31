import { unitCatalogs } from './content/units.ts'
import type { Race } from './content/races.ts'
import { futureBranch } from './future-branches.ts'
import wizard from './generated/wizard-close.webp.ts'
import { closeScale, starterFrames } from './rendering/unit-sheet.ts'
import { wizardFrame } from './rendering/wizard-frame.ts'
import { width, height, sectorBearing, sectors, wheelRadius } from './upgrade-layout.ts'

function preview(id: string, bearing: number) {
  const branch = futureBranch(id)
  if (!branch) return ''
  const { nodes, edges } = branch
  const lines = edges.map(({ from, to }) => `M${nodes[from].at}L${nodes[to].at}`).join('')
  const markers = nodes.map(({ at, radius }) => {
    const square = radius >= 23
    const r = square ? Math.round(radius * .7) : radius
    const shape = square
      ? `<rect x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" rx="2"/>
         <rect x="${-r - 2}" y="${-r - 2}" width="${2 * r + 4}" height="${2 * r + 4}" rx="3" fill="none" stroke-dasharray="3 2"/>`
      : `<circle r="${r}"/>`
    return `<g transform="translate(${at}) rotate(${-bearing})">${shape}
      <use href="#future-mark" transform="scale(${r / 8})"/></g>`
  }).join('')
  return `<radialGradient id="gem-${id}" cy="75%" r="80%">
      <stop stop-color="var(--shade)"/><stop offset="1" stop-color="#231c30"/>
    </radialGradient>
    <path class="future-links" d="${lines}"/>
    <g class="future-nodes" fill="url(#gem-${id})">${markers}</g>`
}

function rim(id: string, index: number) {
  const bearing = sectorBearing(index)
  return `<g transform="rotate(${bearing})" data-sector="${id}">
    <path d="M845 -331A907 907 0 0 1 845 331M925 -362A993 993 0 0 1 925 362"/>
    <path stroke-dasharray="2 15" stroke-width="8" d="M931 -364A1000 1000 0 0 1 931 364"/>
    <path class="jewel" transform="rotate(-22.5)" d="M930 0l17 -5 5 -17 5 17 17 5 -17 5 -5 17 -5 -17Z"/>
    ${preview(id, bearing)}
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
      <path id="future-mark" transform="translate(-4 -5)" stroke="none" fill="currentColor"
        d="M1 0H7V1H8V4H7V5H6V6H5V7H3V5H4V4H5V3H6V2H2V3H0V1H1ZM3 8H5V10H3Z"/>
    </defs>
    <g transform="translate(${width / 2} ${height / 2}) scale(${wheelRadius / 900})">
      ${sectors.map(([id], index) => rim(id, index)).join('')}
      <circle r="185" stroke-dasharray="2 7"/>
      <g class="halo">
        <circle r="101" stroke-dasharray="2 6"/><circle r="90"/><circle r="85"/>
        ${Array.from({ length: 16 }, (_, i) => `<path class="jewel" transform="rotate(${i * 22.5})" d="M0 81l4 7 -4 7 -4 -7Z"/>`).join('')}
      </g>
    </g>
  </svg><div class="player-seal"></div>`
  hub.querySelector('.player-seal')!.append(pose)
  return hub
}
