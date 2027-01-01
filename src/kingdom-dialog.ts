import { track } from './analytics.ts'
import { statContent } from './stat-content.ts'
import { buildingName, unitName } from './locale/en/content.ts'
import { formatNumber as format } from './locale/en/format.ts'
import { kingdomTitle, closeKingdom, settlementsOwned, troopsAlive, allTime, temporaryStats, groups, hits } from './locale/en/kingdom.ts'
import type { Stat } from './battle-counts.ts'
import type { KingdomStats } from './kingdom-stats.ts'

const icons = [
  ['summoned', `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path fill="#29626a" d="M1 12h3v-2h12v2h3v5h-3v2H4v-2H1z"/>
    <path fill="#69dfba" fill-rule="evenodd" d="M2 12h3v-1h10v1h3v4h-3v2H5v-2H2zm3 1v2h10v-2z"/>
    <path fill="#332036" d="M8 0h4v4h3v2h3v3h-4v2h-2v4H8v-4H6V9H2V6h3V4h3z"/>
    <path fill="#f3a342" d="M9 1h2v4h2v1h3v2h-3v1h-2v4H9V9H7V8H4V6h3V5h2z"/>
    <path fill="#fff5bb" d="M9 3h1v3h2v1h-2v3H9V8H7V6h2zM1 2h2v2H1zm15 0h2v2h-2z"/>
  </svg>`],
  ['fallen', `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path fill="#97634e" d="M5 2h10v2h3v3h1v5h-3v3h-2v4H6v-4H4v-3H1V6h2V4h2z"/>
    <path fill="#e1bb88" d="M6 1h8v2h2v2h1v6h-3v3h-1v3H7v-3H5v-3H2V6h1V4h3z"/>
    <path fill="#fff2ca" d="M6 2h6v1h-2v2H6v2H4V4h2zm0 10h3v1H6z"/>
    <path fill="#321f31" d="M4 8h4v3H5v-1H4zm7 0h4v2h-1v1h-3zM9 11h2v2H9zm-1 4h1v3H8zm3 0h1v3h-1zm0-14h2v2h-2v2h-1V3h1z"/>
  </svg>`],
  ['hits', `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path fill="#99533c" d="M1 15h2v-2h2v-2h3v3H6v2H4v2H1z"/>
    <path fill="#7085a2" d="M5 11L15 1h4v5L9 16z"/>
    <path fill="#d7ece6" d="M5 11L15 1h4L7 13z"/>
    <path fill="#fff8d5" d="M5 11L15 1h2L6 12zM3 1h1v2h2v1H4v2H3V4H1V3h2zm12 12h1v2h2v1h-2v2h-1v-2h-2v-1h2z"/>
    <path fill="#d37a31" d="M1 10l2-2 9 9-2 2zM1 16h3v3H1z"/>
    <path fill="#ffda74" d="M2 9l1-1 9 9-1 1zM1 16h2v2H1z"/>
    <path fill="#64d8cb" d="M5 12h3v3H5z"/>
  </svg>`],
  ['killed', `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path fill="#ae3543" d="M4 7V3h3V1h9v2h3v5h-2V6h-3V5h-4v2z"/>
    <path fill="#ff8d4e" d="M5 5V3h3V2h7v1h-5v1H7v1z"/>
    <path fill="#6a647e" d="M6 6h7v2h3v3h1v6h-3v2H4v-2H2v-6h1V8h3z"/>
    <path fill="#b9bbcc" d="M6 6h6v2h2v3H4V8h2zm-3 6h2v5H3z"/>
    <path fill="#32263a" d="M5 12h10v3h-2v2H7v-2H5z"/>
    <path fill="#ffc264" d="M2 10h15v2h-6v7H8v-7H2z"/>
    <path fill="#fff5d4" d="M6 7h3v1H7v2H5V8h1zm-4 3h8v1H2z"/>
  </svg>`],
  ['destroyed', `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path fill="#895441" d="M2 6h4v2h3V6h4v2h4v10H2z"/>
    <path fill="#ddb584" d="M2 6h3v2h4V6h3v4h3v6H2z"/>
    <path fill="#fff0bd" d="M2 6h3v2H2zm0 4h6v1H2zm7-4h3v2H9z"/>
    <path fill="#463042" d="M6 13h2v-1h2v2h1v4H6zm6-3h2v2h-2zM3 12h2v2H3z"/>
    <path fill="#ef6745" d="M5 1h8v2h-2v2H6v2H5zm11 3h3v3h-3z"/>
    <path fill="#ffda71" d="M1 16h3v3H1zm11 1h3v2h-3zm4-3h3v4h-3zM5 1h1v6H5z"/>
  </svg>`],
] as const satisfies readonly [Stat, string][]

export function bindKingdomDialog(stats: KingdomStats, settlements: () => number, strays: () => number, pause: () => void) {
  const button = document.querySelector<HTMLButtonElement>('.kingdom')!
  button.innerHTML = `
    <svg viewBox="0 0 24 20" aria-hidden="true">
      <path fill="#834031" d="M1 4h4v3h3V5h2V1h4v4h2v2h3V4h4v6h-2v8H3v-8H1z"/>
      <path fill="#efa439" d="M1 3h3v3h2v2h3V5h2V1h2v4h2v3h3V6h2V3h3v5h-2v5H3V8H1zm3 12h16v2H4z"/>
      <path fill="#ffda72" d="M2 5h2v3h2v2h4V6h1V4h2v3h-1v5H4V8H2zm14 4h3v2h-3zM4 15h11v1H4z"/>
      <path fill="#6a3340" d="M9 9h2V7h2v2h2v4h-2v2h-2v-2H9z"/>
      <path fill="#28b3aa" d="M10 10h1V9h2v1h1v2h-1v1h-2v-1h-1z"/>
      <path fill="#fff8d2" d="M1 3h3v2H1zm10-2h2v3h-2zm9 2h3v2h-3zM11 9h1v2h-1zm-6 2h2v1H5z"/>
    </svg>
    <span>${kingdomTitle}</span>`
  const dialog = document.querySelector<HTMLDialogElement>('#kingdom')!
  dialog.innerHTML = `
    <div class="menu-heading">
      <h2 id="kingdom-title" tabindex="-1" autofocus>${kingdomTitle}</h2>
      <form method="dialog"><button class="panel dialog-close" aria-label="${closeKingdom}">×</button></form>
    </div>
    <div class="kingdom-now">
      <div><small>${settlementsOwned}</small><strong></strong></div>
      <div><small>${troopsAlive}</small><strong></strong></div>
    </div>
    <small>${allTime}</small>
    <section></section>
    <p role="status" hidden>${temporaryStats}</p>`
  const [owned, alive] = dialog.querySelectorAll('strong')
  const rows = dialog.querySelector('section')!
  const warning = dialog.querySelector('p')!

  function update() {
    if (!dialog.open) return
    const totals = stats.totals()
    warning.hidden = stats.persistent
    owned.textContent = format(settlements())
    alive.textContent = format(stats.alive + strays())
    rows.replaceChildren(...icons.map(([key, icon]) => {
      const entries = [...totals].filter(([name]) => name.startsWith(key + ':')).sort((a, b) => b[1] - a[1])
      const total = entries.reduce((sum, [, count]) => sum + count, 0)
      const group = document.createElement(entries.length ? 'details' : 'div')
      const heading = document.createElement(entries.length ? 'summary' : 'div')
      heading.innerHTML = icon + groups[key] + '<b>' + format(total) + '</b>'
      group.append(heading)
      for (const [name, count] of entries) {
        const row = document.createElement('div')
        const amount = document.createElement('span')
        amount.textContent = format(count)
        const item = name.slice(key.length + 1)
        const spec = statContent(key, item)
        const label = spec ? (key === 'destroyed' ? buildingName(spec) : unitName(spec)) : key === 'hits' ? hits.get(item) ?? item : item
        row.append(label, amount)
        group.append(row)
      }
      return group
    }))
  }
  button.onclick = () => {
    dialog.showModal()
    track('menu_opened', { menu: 'kingdom' })
    pause()
    update()
    dialog.scrollTop = 0
  }
  return update
}
