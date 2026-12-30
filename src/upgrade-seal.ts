import type { Race } from './content/races.ts'

const horns = `
  <path fill="#9e4338" d="M3 3h3v7h3v3h5v9H8v-3H5v-4H3z"/>
  <path fill="#f6974a" d="M3 3h2v8h2v4h4v4H7v-2H5v-3H3z"/>
  <path fill="#ffedab" d="M3 3h2v7H3zm2 8h2v3H5z"/>`
const wings = `
  <path fill="#7fa7cd" d="M1 7h3v3h4v3h6v10H9v-2H6v-3H4v-4H1z"/>
  <path fill="#fff5c3" d="M1 7h3v3h5v3h4v3H8v-2H5v-2H1zm4 9h4v2h3v2H8v-2H5z"/>`

export function seal(race: Race) {
  const side = `
    <path fill="var(--cape)" d="M3 36v-5h4v-3h6v-4h3v5h5v10H7v-3z"/>
    <path fill="var(--lit)" d="M4 35v-4h4v-3h5v3h-3v2H7v2zM9 38v-3h3v-2h3v3h-3v2z"/>
    <path fill="#361e32" d="M9 13h12v22h-4v-2h-4v-3h-3v-5H8v-9h1z"/>
    <path fill="var(--cape)" d="M10 15h11v5h-6v2h-3v7h-2z"/>
    <path fill="var(--lit)" d="M10 16h10v2h-7v2h-3zm2 11h2v3h-2z"/>
    <path fill="#180f23" d="M13 21h5v-2h3v14h-3v-2h-3v-2h-2z"/>
    <path fill="var(--eye)" d="M13 22h3v1h3v4h-4v-2h-2z"/>
    <path fill="#fffbc4" d="M14 23h2v1h2v2h-2v-1h-2z"/>
    ${race === 'demons' ? horns : wings}
    <path fill="#b85e28" d="M8 6h3v2h3v2h3V6h2V3h2v14h-4v-2h-7v-4H8z"/>
    <path fill="#ffc64c" d="M8 6h3v2h3v2h3V6h2V3h2v11h-4v-2h-7v-2H8z"/>
    <path fill="#fff2a1" d="M8 6h3v2H8zm3 3h2v2h-2zm7-2h2v3h-2zm-6 4h5v2h-5z"/>`
  return `<div class="player-seal">
    <svg viewBox="0 0 42 42" aria-hidden="true">${side}<g transform="translate(42 0) scale(-1 1)">${side}</g>
      <path fill="#ffdb58" d="M20 2h2v15h-2zm-4 30h10v3h-2v2h-2v2h-2v-2h-2v-2h-2z"/>
      <path fill="var(--eye)" d="M20 8h2v2h2v3h-2v2h-2v-2h-2v-3h2zm0 25h2v3h-2z"/>
    </svg><span>You</span></div>`
}
