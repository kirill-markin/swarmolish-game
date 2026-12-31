import { unitCatalogs } from './content/units.ts'
import type { Race } from './content/races.ts'
import wizard from './generated/wizard-close.webp.ts'
import { closeScale, starterFrames } from './rendering/unit-sheet.ts'
import { wizardFrame } from './rendering/wizard-frame.ts'
import { width, height, sectorBearing, sectors, wheelRadius } from './upgrade-layout.ts'

// Future branches are silhouettes only. They never enter the purchase graph or receive input.
const silhouettes: Record<string, string> = {
  technocrats: 'M185 0H330L350 20V75L370 95H550L570 115V200H770M350 20V-90L370 -110H455L475 -130V-190H720M475 -130V-45L495 -25H770M650 -25L670 -5V120H810M670 -5V-110H840M550 95V150H470M530 -190V-95H595M380 95V135H430M770 200H810M720 -190H800V-260',
  insects: 'M185 0H300L340 68H420L460 0L420 -68H340L300 0M460 0H540L580 68L540 136H460L420 68M540 0L580 -68L540 -136H460L420 -68M580 68H660L700 0L660 -68H580M540 136L580 204H660L700 136L660 68M540 -136L580 -204H660L700 -136L660 -68M700 0H780L820 -68L780 -136H700M780 0L820 68L780 136H700',
  undead: 'M185 0Q365 -45 535 10T840 0M340 -14Q340 -97 437 -112M340 -14Q355 67 430 84M444 -10Q448 -152 570 -175M444 -10Q440 107 550 141M559 18Q590 -182 720 -225M559 18Q579 178 720 218M670 41Q679 -110 811 -141M670 41Q705 151 830 166M770 30Q774 -30 850 -40M770 30Q795 80 854 81',
  magic: 'M185 0Q348 56 422 -47T728 -222M422 -47Q548 -123 704 -68T840 133Q805 212 706 245M360 0Q485 191 694 189Q800 185 726 45Q692 -15 603 6Q540 40 565 98Q597 149 664 114M520 -134Q678 -190 832 -107M422 -47Q439 143 533 90M340 0Q489 237 616 230',
}

function rim(id: string, index: number) {
  const shape = silhouettes[id]
  return `<g transform="rotate(${sectorBearing(index)})" data-sector="${id}">
    <path d="M845 -331A907 907 0 0 1 845 331M925 -362A993 993 0 0 1 925 362"/>
    <path stroke-dasharray="2 15" stroke-width="8" d="M931 -364A1000 1000 0 0 1 931 364"/>
    <path class="jewel" transform="rotate(-22.5)" d="M930 0l17 -5 5 -17 5 17 17 5 -17 5 -5 17 -5 -17Z"/>
    ${shape ? `<g class="silhouette"><path d="${shape}"/><path d="${shape}" stroke-width="12" stroke-dasharray=".1 32"/></g>` : ''}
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
