import sheet from '../generated/overview-spells.webp.ts'
import { iceBoulders, sigils, type Sigil } from '../rendering/magic-tiles.ts'

const route = 'M38 134 C94 -86 224 286 280 66'
const gaps = 14

function sprite(kind: Sigil, size: number) {
  return `<svg x="${-size / 2}" y="${-size * .8}" style="width:${size}px;height:${size}px"
    viewBox="${sigils.indexOf(kind)} 0 1 1" overflow="hidden">
    <image href="${sheet}" width="${sigils.length}" height="1"/>
  </svg>`
}

export function spellDemo(spell: 'iceWall' | 'tornado'): HTMLElement {
  const demo = document.createElement('div')
  demo.className = 'spell-demo'
  demo.ariaHidden = 'true'
  demo.onanimationend = event => {
    if (event.target === demo) demo.remove()
  }
  const hand = document.querySelector('#wizard-hand')!
  const effect = spell === 'tornado'
    ? `<g class="vortex">${sprite(spell, 64)}</g>`
    : Array.from({ length: gaps + 1 }, (_, i) =>
      `<g class="crag" style="--step:${i / gaps}">${sprite(iceBoulders[i % iceBoulders.length], 46)}</g>`).join('')
  demo.innerHTML = `<svg viewBox="0 0 320 198" style="--route:path('${route}')" fill="none" stroke-linecap="round">
    <path d="${route}" stroke="#241934" stroke-width="8" opacity=".65"/>
    <path d="${route}" stroke="var(--ui-text)" stroke-dasharray="2 9" stroke-width="3"/>
    <path class="trace" d="${route}" stroke="var(--ui-action)" stroke-width="5" pathLength="1" stroke-dasharray="1"/>
    ${effect}
    <g class="gesture">
      <circle r="7" stroke="#291935" fill="var(--ui-action)"/>
      <g transform="translate(-6 -5) scale(1.7)" fill="white" stroke="#211b2b" stroke-linejoin="round">${hand.innerHTML}</g>
    </g>
  </svg>`
  return demo
}
