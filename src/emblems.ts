import type { Ability, Spell, Upgrade } from './progression.ts'

const emblems: Record<Upgrade | Ability | Spell | 'locked' | 'owned', string> = {
  owned: '<path fill="#79ffca" d="M1 9h4v3h3V9h3V6h3V3h5v5h-3v3h-3v3h-3v3H6v-2H4v-2H1z"/>',
  deadeye: '<path fill="#ff6551" fill-rule="evenodd" d="M5 2h10v3h3v10h-3v3H5v-3H2V5h3zm1 4v8h8V6z"/><path fill="#fff3c1" d="M8 0h4v5H8zm0 15h4v5H8zM0 8h5v4H0zm15 0h5v4h-5zM8 8h4v4H8z"/>',
  siegecraft: '<path fill="#c6d6e5" d="M1 3h4v3h3V3h4v3h3V3h4v7H1zM2 11h7v3H2zm9 0h7v3h-7zM1 15h18v3H1z"/><path fill="#ffad39" d="M9 8h5l-3 5h3l-7 7 2-5H6z"/>',
  haste: '<path fill="#6fffd7" d="M1 3h5v3h3v3h2v2H9v3H6v3H1v-3h3v-3h2V9H4V6H1z"/><path fill="#fff7ab" d="M10 3h4v3h3v3h2v2h-2v3h-3v3h-4v-3h2v-3h2V9h-2V6h-2z"/>',
  aegis: '<path fill="#5ed5ff" d="M6 1h8v2h3v3h2v8h-2v3h-3v2H6v-2H3v-3H1V6h2V3h3z"/><path fill="#6656b9" d="M6 4h8v2h2v8h-2v2H6v-2H4V6h2z"/><path fill="#fffbc6" d="M9 4h2v3h2v2h3v2h-3v2h-2v3H9v-3H7v-2H4V9h3V7h2z"/>',
  fury: '<path fill="#fb5142" d="M1 2h3v4h3V4h6v2h3V2h3v9h-2v4h-3v3H6v-3H3v-4H1z"/><path fill="#ffeb74" d="M4 8h3v2h2v3H6v-2H4zm12 0v3h-2v2h-3v-3h2V8z"/>',
  locked: '<path fill="#baaca1" d="M5 8V4h2V2h6v2h2v4h2v10H3V8zm2 0h6V5h-2V4H9v1H7z"/><path fill="#302734" d="M8 11h4v2h-1v3H9v-3H8z"/>',
  shieldWall: '<path fill="#ffcc58" d="M1 4h8V2h2v2h8v9h-2v2h-3v2h-3v2H9v-2H6v-2H3v-2H1z"/><path fill="#168cab" d="M3 6h14v6h-3v2h-3v2H9v-2H6v-2H3z"/><path fill="#fafff0" d="M9 6h2v3h3v2h-3v3H9v-3H6V9h3z"/>',
  fireArrows: '<path fill="#fa5b29" d="M2 9h3V6h3V1h3v3h3v5h2V7h2v8h-2v2h-3v2H6v-2H4v-2H2z"/><path fill="#ffcf43" d="M6 11h3V7h2v4h2v3h2v2h-3v2H8v-2H6z"/><path fill="#fff6cb" d="M9 13h2v4H9z"/>',
  multishot: '<path fill="#fff1ce" d="M1 3h8V1h2v2h2v2h-2v2H9V5H1zm6 6h8V7h2v2h2v2h-2v2h-2v-2H7zm-6 6h8v-2h2v2h2v2h-2v2H9v-2H1z"/>',
  lastBlast: '<path fill="#fb703a" d="M8 6V1h4v5h3V4h4v4h-3v4h3v4h-5v-2h-2v5H8v-5H5v2H1v-4h3V8H1V4h4v2z"/><path fill="#ffe175" d="M8 5h4v3h3v4h-3v3H8v-3H5V8h3z"/>',
  sappers: '<path fill="#bfcee2" d="M1 4h4v3h2V4h2v5H1zm11 0h2v3h2V4h3v5h-7zM1 10h6v3H1zm12 0h6v3h-6zM1 14h4v3H1zm14 0h4v3h-4z"/><path fill="#ffb632" d="M8 11h3v3H8zm2 4h3v3h-3z"/>',
  reserves: '<path fill="#68f5d3" d="M1 7h4v4H1zm0 5h4v5H1zM15 7h4v4h-4zm0 5h4v5h-4z"/><path fill="#ffcf55" d="M7 3h6v6H7zm0 7h6v7H7z"/>',
  swords: `<path fill="#9bb6cb" d="M5 11h2V9h2V7h2V5h2V3h2V1h4v5h-2v2h-2v2h-2v2h-2v2H9v2H5z"/>
    <path fill="#fffbed" d="M5 11h2V9h2V7h2V5h2V3h2V1h4v2h-2v2h-2v2h-2v2h-2v2H9v2H5z"/>
    <path fill="#ffb632" d="M3 9h3v2h2v2h2v2h2v3H9v-2H7v-1H5v2H3v2H0v-3h2v-2h2v-2H3z"/>`,
  shields: `<path fill="#ffbf43" d="M9 1h2v1h4v1h4v8h-2v3h-2v2h-2v2h-2v1H9v-1H7v-2H5v-2H3v-3H1V3h4V2h4z"/>
    <path fill="#007f9e" d="M8 4h4v1h5v5h-2v3h-2v2h-2v2H9v-2H7v-2H5v-3H3V5h5z"/>
    <path fill="#6ef4ed" d="M8 4h2v12H9v-1H7v-2H5v-3H3V5h5z"/>`,
  volley: `<path fill="#64ebdb" d="M0 5h10v2H0zm3 8h7v2H3zM1 9h5v2H1z"/>
    <path fill="#fff1ce" d="M8 9h6V5h2v2h2v2h2v2h-2v2h-2v2h-2v-4H8z"/>
    <path fill="#ffba38" d="M6 7h3v2h2v2H9v2H6z"/>`,
  longbows: `<path fill="#ffb632" d="M1 2h7v2h4v2h3v3h2v4h2v6h-3v-6h-2V9h-3V6H7V5H1z"/>
    <path fill="#fff1ce" d="M3 15h2v-2h2v-2h2V9h2V7h2V5h2V2h4v4h-3v2h-2v2h-2v2h-2v2H8v2H6v2H3z"/>
    <path fill="#52e3cd" d="M1 13h3v3h3v3H1z"/>`,
  march: `<path fill="#68eada" d="M0 4h6v2H0zm2 4h4v2H2zm-2 4h5v2H0z"/>
    <path fill="#b56639" d="M8 2h8v4h-2v6h3v2h2v4H6v-6h2z"/>
    <path fill="#ffcf55" d="M7 2h10v3H7zm0 8h7v2H7zm-2 6h14v2H5z"/>
    <path fill="#fff6ca" d="M9 9h3v4H9z"/>`,
}

export function emblem(id: keyof typeof emblems) {
  return `<svg viewBox="0 0 20 20" aria-hidden="true">${emblems[id]}</svg>`
}
