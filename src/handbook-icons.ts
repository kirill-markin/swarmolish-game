import { emblem, statEmblem } from './emblems.ts'

function symbol(paths: string): string {
  return `<svg aria-hidden="true" viewBox="0 0 12 12">${paths}</svg>`
}

const icons = {
  health: statEmblem('health'),
  armor: symbol(`
    <path fill="#9397bb" d="M1 3h1V2h2V1h4v1h2v1h1v7H9v1H7V7h2V6H7v1H5V6H3v1h2v4H3v-1H1z"/>
    <path fill="#dfe7ed" d="M2 5V3h1V2h2v3zM6 2h2v1h1v1H6zM2 7h1v2H2z"/>
    <path fill="#ffcd55" d="M5 5h2v6H5z"/>`),
  light: symbol(`
    <path fill="#a96c46" d="M1 3h2V2h1V1h1v3h2V1h1v1h1v1h2v3H9v5H3V6H1z"/>
    <path fill="#efb369" d="M1 3h2V2h1v3h4V2h1v1h1v2H8v3H4V5H1z"/>
    <path fill="#74483a" d="M3 8h6v1H3z"/><path fill="#ffda75" d="M5 8h2v2H5z"/>`),
  ground: symbol(`
    <path fill="#915538" d="M1 6h10v4h-1v1H2v-1H1z"/>
    <path fill="#d99854" d="M1 7h5v1H4v2H2V9H1zM8 8h2v1H8z"/>
    <path fill="#74ad49" d="M0 5h2V3h1v1h1v1h2V3h1V2h1v3h2V4h1v1h1v2H8v1H6V7H0z"/>
    <path fill="#c6e883" d="M0 5h6v1H0zM6 3h1V2h1v1H7v2H6zM9 5h2v1H9z"/>`),
  air: statEmblem('wings'),
  speed: statEmblem('speed'),
  terrain: symbol(`
    <path fill="#735850" d="M0 9l5-8 3 5 1-2 3 5v1H0z"/>
    <path fill="#d4925b" d="M0 9l5-8v4L3 9zM6 9l3-5v5z"/>
    <path fill="#fff1ce" d="M2 6l3-5 3 5-3-1-1 1-1-1z"/>
    <path fill="#a8cf66" d="M0 9h5v1h3V9h4v2H0z"/>`),
  sword: statEmblem('damage'),
  bow: statEmblem('firingRate'),
  sweep: symbol(`
    <path fill="#eb9d51" d="M1 2h6v1h2v1h1v2h1v3h1v1H8V8H7V6H6V5H5V4H3V3H1z"/>
    <path fill="#fff1b7" d="M1 2h6v1h2v1h1v2h1v2H9V6H8V5H7V4H5V3H1z"/>
    <path fill="#fff1ce" d="M1 5h2v1h2v1h1v2H5V8H4V7H3V6H1z"/>`),
  heal: statEmblem('healing'),
  range: symbol(`
    <path fill="#ffd578" d="M0 5h1V4h1V3h2v2h4V3h2v1h1v1h1v2h-1v1h-1v1H8V7H4v2H2V8H1V7H0z"/>
    <path fill="#fff1ce" d="M1 5h10v1H1zM2 4h2v1H2zM8 4h2v1H8z"/>`),
  time: statEmblem('duration'),
  wood: symbol(`
    <path fill="#87432e" d="M0 6l6-5h4v1h1v1h1v4l-6 5H2v-1H1v-1H0z"/>
    <path fill="#ce773a" d="M0 6l6-5h4v1L4 7zM7 8l5-4v1L7 9z"/>
    <path fill="#ffe198" d="M1 6l6-5h2L3 6zM1 6h4v1h1v3H5v1H2v-1H1z"/>
    <path fill="#bd6634" d="M2 7h2v1h1v2H3V9H2z"/>`),
  stone: symbol(`
    <path fill="#757590" d="M0 7l4-5h5l3 4v3l-2 2H2L0 9z"/>
    <path fill="#b5bdcc" d="M0 7l4-5h5L7 7 6 10H2L0 8zM9 5l2 2v1H8z"/>
    <path fill="#edf2ef" d="M1 6l3-4h5L7 4H4L3 6z"/>`),
  wall: symbol(`
    <path fill="#88869e" d="M0 2h3v2h2V2h2v2h2V2h3v9H0z"/>
    <path fill="#d8d5d9" d="M0 2h3v1H0zM5 2h2v1H5zM9 2h3v1H9zM0 4h12v1H0zM0 7h12v1H0z"/>
    <path fill="#4a405b" d="M0 6h12v1H0zM0 9h12v1H0zM3 7h1v2H3zM8 7h1v2H8zM5 4h1v2H5zM5 10h1v1H5z"/>`),
  building: symbol(`
    <path fill="#e7ae6a" d="M1 5h10v6H1z"/><path fill="#ffebae" d="M2 6h6v5H2z"/>
    <path fill="#754138" d="M4 8h3v3H4zM8 7h2v2H8z"/>
    <path fill="#b64132" d="M0 5h1V4h1V3h1V2h1V1h4v1h1v1h1v1h1v1h1v1H0z"/>
    <path fill="#ff9650" d="M0 5h1V4h1V3h1V2h1V1h3v1H6v1H5v1H4v1H3v1H0z"/>`),
  fire: statEmblem('fireArrows'),
  siege: emblem('sappers'),
  troops: statEmblem('limit'),
  magic: emblem('spellEcho'),
  radius: statEmblem('radius'),
  star: '<svg aria-hidden="true" viewBox="0 0 20 20" fill="#ffda75"><use href="#quest-star"/></svg>',
  shield: statEmblem('shieldDurability'),
  target: statEmblem('range'),
  cost: symbol(`<image href="${new URL('./input/upgrades.svg', import.meta.url)}" width="12" height="12"/>`),
  check: symbol('<path fill="var(--ui-success)" d="M0 6l2-2 3 3 5-6 2 2-7 8z"/>'),
  cross: symbol('<path fill="#ff8474" d="M1 3l2-2 3 3 3-3 2 2-3 3 3 3-2 2-3-3-3 3-2-2 3-3z"/>'),
  info: symbol(`
    <path fill="#95c7ea" d="M3 1h6v1h1v1h1v6h-1v1H9v1H3v-1H2V9H1V3h1V2h1z"/>
    <path fill="#302734" d="M5 2h2v2H5zM4 5h3v3h1v1H4V8h1V6H4z"/>`),
  move: emblem('moveWizard'),
  gate: symbol(`
    <path fill="#9696ad" d="M0 1h3v2h6V1h3v10H0z"/>
    <path fill="#e4dfd9" d="M0 1h3v2H0zM9 1h3v2H9zM3 3h6v1H3zM0 6h2v1H0zM10 6h2v1h-2z"/>
    <path fill="#63382b" d="M2 7h1V6h1V5h4v1h1v1h1v4H2z"/>
    <path fill="#d08540" d="M3 7h1V6h1v5H3zM7 6h1v1h1v4H7z"/>`),
  training: symbol(`<image href="${new URL('./input/journal.svg', import.meta.url)}" width="12" height="12"/>`),
  warning: symbol(`
    <path fill="#ffcd55" d="M5 1h2l5 9v1H0v-1z"/>
    <path fill="#422539" d="M5 4h2v4H5zM5 9h2v1H5z"/>`),
}

export type FactIcon = keyof typeof icons

export function factIcon(icon: FactIcon): string {
  return icons[icon]
}
