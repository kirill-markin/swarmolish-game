import { unitCatalogs } from './content/units.ts'
import type { Race } from './content/races.ts'
import { futureSymbols } from './emblems.ts'
import { futureBranch } from './future-branches.ts'
import wizard from './generated/wizard-close.webp.ts'
import { closeScale, starterFrames } from './rendering/unit-sheet.ts'
import { wizardFrame } from './rendering/wizard-frame.ts'
import { width, height, sectorAngle, sectorBearing, sectors, wheelRadius } from './upgrade-layout.ts'

function preview(id: string, bearing: number) {
  const branch = futureBranch(id)
  if (!branch) return ''
  const { nodes, edges } = branch
  const lines = edges.map(({ from, to }) => `M${nodes[from].at}L${nodes[to].at}`).join('')
  const markers = nodes.slice(1).map(({ at, radius }) => {
    const square = radius >= 23
    const r = square ? Math.round(radius * .7) : radius
    const shape = square
      ? `<rect x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" rx="2"/>
         <rect x="${-r - 2}" y="${-r - 2}" width="${2 * r + 4}" height="${2 * r + 4}" rx="3" fill="none" stroke-dasharray="3 2"/>`
      : `<circle r="${r}"/>`
    return `<g transform="translate(${at}) rotate(${-bearing})">${shape}
      <use href="#future-${square ? id : 'mark'}" x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}"/></g>`
  }).join('')
  return `<radialGradient id="gem-${id}" cy="75%" r="80%">
      <stop stop-color="var(--shade)"/><stop offset="1" stop-color="#231c30"/>
    </radialGradient>
    <path class="future-links" d="${lines}"/>
    <g class="future-nodes" fill="url(#gem-${id})">${markers}</g>`
}

function rim(id: string, index: number) {
  const bearing = sectorBearing(index)
  function arc(radius: number) {
    const angle = (sectorAngle / 2 - 1) * Math.PI / 180
    const x = radius * Math.cos(angle), y = radius * Math.sin(angle)
    return `M${x} ${-y}A${radius} ${radius} 0 0 1 ${x} ${y}`
  }
  return `<g transform="rotate(${bearing})" data-sector="${id}">
    <path d="${arc(907)}${arc(993)}"/>
    <path stroke-dasharray="2 15" stroke-width="8" d="${arc(1000)}"/>
    <path class="jewel" transform="rotate(${-sectorAngle / 2})" d="M930 0l17 -5 5 -17 5 17 17 5 -17 5 -5 17 -5 -17Z"/>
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
  hub.innerHTML = `<div class="tree-glow"></div><svg viewBox="0 0 ${width} ${height}">
    <defs>${futureSymbols()}</defs>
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
