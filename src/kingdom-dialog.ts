import type { KingdomStats, Stat } from './kingdom-stats.ts'

const groups = [
  ['summoned', 'Troops summoned', `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path fill="#66dcb6" d="M7 2h6v5h5v6h-5v5H7v-5H2V7h5z"/>
    <path fill="#caffdc" d="M7 2h6v2H9v5H2V7h5z"/>
  </svg>`],
  ['fallen', 'Troops fallen', `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path fill="#fff1ce" d="M6 2h8v2h3v2h1v7h-3v2h-1v3H6v-3H5v-2H2V6h1V4h3z"/>
    <path fill="#b98653" d="M14 4h3v2h1v7h-3v2h-1v3H6v-2h6v-3h2v-2h2V6h-2z"/>
    <path fill="#302734" d="M4 8h4v4H4zm8 0h4v4h-4zm-3 4h2v2H9zm-1 4h1v2H8zm3 0h1v2h-1z"/>
  </svg>`],
  ['hits', 'Hits landed', `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path fill="#996335" d="M1 17h2v-2h2v-2h2v2H5v2H3v2H1z"/>
    <path fill="#ffc756" d="M2 10h2v2h2v2h2v2h2v2H7v-2H5v-2H3v-2H2zM1 16h3v3H1z"/>
    <path fill="#9bb6cb" d="M5 11h2V9h2V7h2V5h2V3h2V1h4v5h-2v2h-2v2h-2v2h-2v2H9v2H8v-2H6z"/>
    <path fill="#fffbed" d="M5 11h2V9h2V7h2V5h2V3h2V1h4v2h-2v2h-2v2h-2v2h-2v2H9v2H7v-1H5z"/>
  </svg>`],
  ['killed', 'Enemies defeated', `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path fill="#d95243" d="M7 1h8v2h3v4h-3V5h-4v3H7z"/>
    <path fill="#ffb632" d="M7 1h6v2H9v2H7z"/>
    <path fill="#a6a0ad" d="M6 5h7v2h2v2h2v8h-3v2H6v-2H3V9h1V7h2z"/>
    <path fill="#fff1ce" d="M6 5h5v2H6v2H4V7h2zM3 9h14v2H3zM9 11h2v8H9z"/>
    <path fill="#524154" d="M4 11h5v2H6v3H4zm7 0h5v5h-2v-3h-3z"/>
  </svg>`],
  ['destroyed', 'Buildings destroyed', `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path fill="#d95243" d="M9 1h8v2h-2v2H9z"/>
    <path fill="#fff1ce" d="M8 1h1v7H8zM1 6h3v2h2V6h2v2h4V6h2v2h2V6h3v6H1z"/>
    <path fill="#a6a0ad" d="M2 10h16v7h1v2H1v-2h1z"/>
    <path fill="#524154" d="M4 11h2v3H4zm10 0h2v3h-2zm-6 3h4v1h1v4H7v-4h1z"/>
  </svg>`],
] as const satisfies readonly [Stat, string, string][]

export function bindKingdomDialog(stats: KingdomStats, settlements: () => number, strays: () => number, pause: () => void) {
  const button = document.querySelector<HTMLButtonElement>('.kingdom')!
  button.innerHTML = `
    <svg viewBox="0 0 24 20" aria-hidden="true">
      <path fill="#d17531" d="M1 4h3v2h3v2h2V5h2V1h2v4h2v3h2V6h3V4h3v7h-2v7H3v-7H1z"/>
      <path fill="#ffd363" d="M1 3h3v3h3v2h3V4h1V1h2v3h1v4h3V6h3V3h3v6h-2v4H3V9H1zm2 12h18v2H3z"/>
      <path fill="#fff6bb" d="M1 3h3v3H1zm10-2h2v3h-2zm9 2h3v3h-3z"/>
      <path fill="#138687" d="M10 8h4v4h-4z"/>
    </svg>
    <span>My Kingdom<small id="territory"></small></span>`
  const dialog = document.querySelector<HTMLDialogElement>('#kingdom')!
  dialog.innerHTML = `
    <div class="menu-heading">
      <h2 id="kingdom-title" tabindex="-1" autofocus>My Kingdom</h2>
      <form method="dialog"><button class="panel dialog-close" aria-label="Close kingdom">×</button></form>
    </div>
    <div class="kingdom-now">
      <div><small>Settlements</small><strong></strong></div>
      <div><small>Troops alive</small><strong></strong></div>
    </div>
    <small>All time</small>
    <section></section>
    <p role="status" hidden>Statistics are temporary. Browser storage is unavailable.</p>`
  const [owned, alive] = dialog.querySelectorAll('strong')
  const rows = dialog.querySelector('section')!
  const warning = dialog.querySelector('p')!
  const format = new Intl.NumberFormat('en').format

  function update() {
    if (!dialog.open) return
    const totals = stats.totals()
    warning.hidden = stats.persistent
    owned.textContent = format(settlements())
    alive.textContent = format(stats.alive + strays())
    rows.replaceChildren(...groups.map(([key, label, icon]) => {
      const entries = [...totals].filter(([name]) => name.startsWith(key + ':')).sort((a, b) => b[1] - a[1])
      const total = entries.reduce((sum, [, count]) => sum + count, 0)
      const group = document.createElement(entries.length ? 'details' : 'div')
      const heading = document.createElement(entries.length ? 'summary' : 'div')
      heading.innerHTML = icon + label + '<b>' + format(total) + '</b>'
      group.append(heading)
      for (const [name, count] of entries) {
        const row = document.createElement('div')
        const amount = document.createElement('span')
        amount.textContent = format(count)
        row.append(name.slice(key.length + 1), amount)
        group.append(row)
      }
      return group
    }))
  }
  button.onclick = () => {
    dialog.showModal()
    pause()
    update()
    dialog.scrollTop = 0
  }
  return { territory: button.querySelector('small')!, update }
}
