import type { unitTracks, spellTracks } from './content/training-ids.ts'
import type { Ability, Spell, Upgrade } from './progression.ts'

function paint(...layers: readonly [color: string, path: string][]) {
  return layers.map(([color, path]) => `<path fill="#${color}" d="${path}"/>`).join('')
}

const ivory = 'fff6cf', amber = 'ffc349', ember = 'f56830', ruby = 'c73651'
const teal = '11948c', mint = '67efc3', azure = '3087cd', ice = '83eaff'
const ink = '2e1c38', plum = '8054be', lilac = 'd3a6ff', steel = '8aa2bb'

const spells = {
  fireball: paint(
    [ruby, 'M0 1h3v2h4v2h4v2h4v2h2v2h2v5h-2v2h-2v1H9v-1H7v-2H5v-3H3v-3h2V8H3V6H1zM11 2h3v2h-3zM1 14h2v2H1z'],
    [ember, 'M3 4h2v2h4v2h5v1h2v2h2v5h-2v2H9v-2H7v-3H5v-2h3V9H6V7H3z'],
    [amber, 'M7 7h2v2h4v2h3v5h-2v1h-4v-2H9v-3h1v-1H8zM15 5h2v2h-2z'],
    [ivory, 'M11 12h3v1h1v2h-3v-1h-1zM0 1h2v2H0z']),
  healing: paint(
    [teal, 'M8 3h5v4h4v5h-4v4H8v-4H4V7h4zM1 12h2v2h2v2h2v1h6v-1h2v-2h2v-2h2v4h-2v2h-3v1H6v-1H3v-2H1z'],
    [mint, 'M7 1h5v5h4v4h-4v4H7v-4H3V6h4zM1 12h2v2H1zM17 12h2v2h-2zM5 16h2v1H5zM13 16h2v1h-2z'],
    [ivory, 'M7 1h5v1H9v5H3V6h4zM1 2h2v2H1zM16 3h2v2h-2z']),
  shockWave: paint(
    [azure, 'M0 10h2v3h3v2h10v-2h3v-3h2v5h-3v2H3v-2H0zM4 10h2v1h8v-1h2v3H4z'],
    [ice, 'M0 9h2V7h3v2H2v4H0zM15 7h3v2h2v4h-2V9h-3zM5 14h10v1H5zM6 4H4V2h2zM14 2h2v2h-2z'],
    [ivory, 'M9 0h2v5h2v2h2v2h-3v2H8V9H5V7h2V5h2zM2 12h3v2H2zM15 12h3v2h-3z']),
  arrowStorm: paint(
    [ember, 'M1 2h2v2h1V2h2v4H1zM8 5h2v2h1V5h2v4H8zM15 1h2v2h1V1h2v4h-5z'],
    [amber, 'M2 5h2v7H2zM9 8h2v7H9zM16 4h2v7h-2z'],
    [ivory, 'M0 10h6v2H5v2H4v2H2v-2H1v-2H0zM7 13h6v2h-1v2h-1v2H9v-2H8v-2H7zM14 9h6v2h-1v2h-1v2h-2v-2h-1v-2h-1z']),
  giantsFist: paint(
    ['646285', 'M2 6h2V3h4V1h4v2h4v2h2v8h-2v2h-2v4H6v-4H4v-2H2z'],
    [steel, 'M2 5h3v4H2zM6 3h3v6H6zM10 2h3v7h-3zM14 5h3v4h-3zM3 10h8v2H8v2H4zM10 13h5v2h-5z'],
    [ivory, 'M2 5h3v1H2zM6 3h3v2H6zM10 2h3v2h-3zM14 5h3v1h-3zM3 10h6v1H3z'],
    [amber, 'M5 16h10v2H5zM0 1h2v2H0zM17 1h2v2h-2z']),
  iceWall: paint(
    [azure, 'M1 8h2V6h2v2h2V4h2V1h2v3h2v5h1V6h2V4h2v3h1v10h-3v2H4v-2H1z'],
    [ice, 'M1 8h3v6h2v2H1zM7 5h2V3h1v10h2v4H7zM14 7h2V5h1v8h-1v3h-2z'],
    [ivory, 'M1 8h2V6h2v2H3v3H1zM7 4h2V1h2v3H9v5H7zM14 6h2V4h2v2h-2v3h-2zM5 15h2v2H5zM11 17h4v1h-4z']),
  protectiveDome: paint(
    [plum, 'M1 10h2V7h2V5h3V4h4v1h3v2h2v3h2v5h-3v2H4v-2H1z'],
    [azure, 'M1 10h2V7h2V5h3V4h4v2H9v2H7v2H5v5h10v-2h4v3h-3v2H4v-2H1z'],
    [ice, 'M1 9h2V6h2V4h3V3h4v1h3v2h2v3h2v5h-2V9h-2V7h-2V6H7v1H5v2H3v5H1zM5 15h10v1H5z'],
    [ivory, 'M3 6h2V4h3V3h4v1H8v2H5v2H3zM9 8h2v2h2v1h-2v2H9v-2H7v-1h2zM16 1h2v2h-2z']),
  tornado: paint(
    [plum, 'M1 4h18v4h-3v3h-2v3h-3v3H9v2H6v-4h2v-3H5V9H3V7H1z'],
    [steel, 'M3 3h14v1h2v2h-2v1H3V6H1V4h2zM4 9h10v2H4zM7 13h4v2H7zM6 17h3v2H6z'],
    [ice, 'M2 2h3V1h11v1h2v2h-3V3H5v1H2zM1 5h3v1h10v1H3V6H1zM4 9h9V8h4v2h-3v1H4zM7 13h5v-1h2v2h-3v1H7z'],
    [ivory, 'M2 2h3V1h8v1H5v1H2zM4 9h5v1H4zM6 17h2v1H6zM1 12h2v2H1zM16 14h2v2h-2z']),
  earthquake: paint(
    ['975036', 'M0 8h8v4H6v3h3v3H0zM12 9h8v9h-8v-2h2v-4h-2z'],
    ['ea9b5b', 'M0 7h8v2H6v2H0zM2 12h3v2H2zM13 8h7v4h-5v-2h-2zM16 14h3v2h-3z'],
    [ember, 'M10 6h3v3h-2v2H9v1h4v3h-2v2H9v-3H7v-4h2V8h1z'],
    [ivory, 'M0 7h6v1H0zM15 8h5v1h-5zM4 3h2v2H4zM10 2h2v3h-2zM15 4h2v2h-2zM8 10h2v2H8z']),
  portal: paint(
    [plum, 'M7 1h6v2h3v3h2v10h-2v2h3v1H1v-1h3v-2H2V6h2V3h3z'],
    [ink, 'M8 4h4v2h2v10H6V6h2z'],
    [lilac, 'M7 1h6v2h3v3h1v8h-2V7h-2V5H7v2H5v8H3V6h1V3h3zM4 16h12v2H4z'],
    [ivory, 'M7 1h5v1H8v2H5v2H4V3h3zM4 16h8v1H4z'],
    [mint, 'M9 8h2v2h2v1h-2v2H9v-2H7v-1h2zM0 5h2v2H0zM18 10h2v2h-2z']),
  resurrection: paint(
    [teal, 'M0 6h2v2h4v6H4v-2H2v-2H0zM20 6h-2v2h-4v6h2v-2h2v-2h2zM3 17h14v2H3z'],
    [mint, 'M0 5h2v1h4v3H2V8H0zM20 5h-2v1h-4v3h4V8h2zM4 15h12v2H4z'],
    [amber, 'M7 2V1h6v1h2v2H5V2zM8 6h4v2h2v3h-2v5H8v-5H6V8h2z'],
    [ivory, 'M6 2h7v1H6zM8 6h3v3h2v1h-3v5H8v-5H6V8h2z']),
  timeStop: paint(
    [amber, 'M6 1h8v2h3v3h2v8h-2v3h-3v2H6v-2H3v-3H1V6h2V3h3z'],
    [ink, 'M7 3h6v2h2v2h2v6h-2v2h-2v2H7v-2H5v-2H3V7h2V5h2z'],
    [ivory, 'M6 1h7v1H6zM3 3h3v2H3zM1 6h2v5H1zM9 5h2v4h4v2H9z'],
    [ice, 'M6 11h2v2H6zM8 9h2v2H8zM14 13h2v6h-2zM17 13h2v6h-2z']),
  armageddon: paint(
    [ruby, 'M8 1h2v4H9v3H8v4H7v2H2v-2H0V8h2V6h2V5h2V3h2zM17 6h2v4h-1v4h-1v3h-2v2h-5v-2H9v-4h2v-2h2V9h2V8h2z'],
    [ember, 'M7 4h1v4H6v4H1V8h2V7h2V5h2zM15 10h2v3h-2v4h-5v-4h2v-2h3zM15 0h3v3h-2v2h-3V2h2z'],
    [amber, 'M4 7h2v4H2V9h2zM13 12h2v4h-4v-2h2zM14 2h2v2h-2zM5 17h2v2H5z'],
    [ivory, 'M2 9h2v2H2zM11 14h2v2h-2z']),
  blackHole: paint(
    [plum, 'M7 2h6v1h2v2h2v3h2v5h-2v2h-2v2h-2v1H7v-1H5v-2H3v-2H1V8h2V5h2V3h2z'],
    [lilac, 'M6 4h2V3h5v1h2v2h1v7h-2v2H6v-2H4V6h2zM0 11h3V9h3v5H0zM14 7h3V5h3v4h-6z'],
    ['160f29', 'M8 5h4v1h2v2h1v4h-1v2h-2v1H8v-1H6v-2H5V8h1V6h2z'],
    [amber, 'M0 13h5v-1h4v-1h4v-1h3V8h3V6h1v4h-3v2h-4v1H9v1H2v-1z'],
    [ivory, 'M3 12h5v1H3zM9 11h4v1H9zM8 3h4v1H8zM2 3h2v2H2zM17 16h2v2h-2z']),
  cataclysm: paint(
    [ruby, 'M6 1h8v1h3v2h2v2h1v3h-3v2h-4v3h2v2h4v2H1v-2h4v-2h2v-3H3V9H0V6h1V4h2V2h3z'],
    [ember, 'M6 1h8v1h3v3h2v3h-4v1h-3v6h2v2H6v-2h2V9H4V8H1V5h2V2h3zM0 12h5v2H0zM15 12h5v2h-5z'],
    [amber, 'M6 1h7v2h3v2h-5v2H9V5H4v2H2V4h2V2h2zM8 8h3v6H8zM4 17h12v2H4z'],
    [ivory, 'M6 2h5v1H6zM3 4h3v1H3zM9 8h1v5H9zM7 16h5v2H7z']),
  moonfall: paint(
    [plum, 'M6 1h8v1h2v2h2v3h1v5h-2v3H4v-2H2V9H1V5h2V3h3z'],
    [steel, 'M6 1h7v2h3v2h1v4h-2v3h-3v2H6v-1H4v-2H2V5h1V3h3z'],
    [ivory, 'M6 1h7v2H9v2H6v1H4v4H2V5h1V3h3zM6 7h3v2H6zM12 4h2v2h-2z'],
    [azure, 'M0 11h2v2h3v2h10v-2h3v-2h2v5h-3v2h-3v1H6v-1H3v-2H0z'],
    [ice, 'M0 10h2v2h2v2h3v2H4v-1H2v-2H0zM20 10h-2v2h-2v2h-3v2h3v-1h2v-2h2zM7 17h6v1H7z']),
} satisfies Record<Spell, string>

const passives = {
  wideBrush: paint(
    [teal, 'M1 12h9v5H7v2H1zM11 14h2v3h-2z'],
    [mint, 'M1 12h8v2H1zM1 16h6v1H1zM10 15h1v2h-1z'],
    ['bc6d42', 'M4 13v-3h2V8h2V6h4V4h2V2h2V0h3v4h-2v2h-2v2h-2v4h-2v2H7z'],
    [amber, 'M7 7h3v2h2v2h1v2h-3v-2H8V9H7zM14 4h2V2h2v2h-2v2h-2z'],
    [ivory, 'M4 10h2V9h2v2h2v2H4zM8 6h2v2H8z']),
  magicalPresence: paint(
    [teal, 'M0 13h2v-2h3v2H2v2h3v1h10v-1h3v-2h-3v-2h3v2h2v3h-3v1h-3v1H6v-1H3v-1H0z'],
    [mint, 'M2 14h2v1H2zM5 16h8v1H5zM16 14h2v1h-2z'],
    [plum, 'M4 12h2v-2h1V7h1V4h2V2h2V1h4v2h-3v2h-1v3h1v2h1v2h2v2H4z'],
    [lilac, 'M7 9V7h1V4h2V2h2V1h3v1h-3v2h-2v3H9v2zM4 12h6v1H4z'],
    [amber, 'M6 10h8v1H6zM2 3h2v2H2zM16 7h2v2h-2z'],
    [ivory, 'M9 9h2v3H9z']),
  vitality: paint(
    [ruby, 'M1 5h2V3h5v2h4V3h5v2h2v6h-2v2h-2v2h-2v2h-2v2H9v-2H7v-2H5v-2H3v-2H1z'],
    ['ff6661', 'M1 5h2V3h5v2h4V3h4v6h-2v2h-2v2h-2v2H8v-2H4v-2H1z'],
    [ivory, 'M3 5h4v2H5v2H3zM14 0h2v3h3v2h-3v3h-2V5h-3V3h3z']),
  regeneration: paint(
    [teal, 'M2 5h2V3h3V1h6v2h3V1h2v7h-7V6h3V5h-2V4H7v1H5v2H4v3H1V7h1zM19 11v3h-2v2h-2v2h-3v1H7v-2H4v2H2v-7h7v2H6v1h2v1h4v-1h2v-2h2v-2z'],
    [mint, 'M2 5h2V3h3V1h6v2H7v1H5v2H3v2H1V7h1zM11 6h5V1h2v6h-7zM2 12h7v2H4v3H2zM16 11h2v3h-2v2h-2v-3h2z'],
    [ivory, 'M9 7h2v2h2v2h-2v2H9v-2H7V9h2z']),
  sappers: paint(
    [steel, 'M1 4h4v3h2V4h2v5H1zm11 0h2v3h2V4h3v5h-7zM1 10h6v3H1zm12 0h6v3h-6zM1 14h4v3H1zm14 0h4v3h-4z'],
    [ivory, 'M1 4h4v1H1zM16 4h3v1h-3zM1 10h6v1H1zM13 10h6v1h-6z'],
    [amber, 'M8 11h3v3H8zm2 4h3v3h-3z']),
  magicReserve: paint(
    [plum, 'M6 2h8v5h2v2h2v7h-2v2h-2v1H6v-1H4v-2H2V9h2V7h2z'],
    [lilac, 'M6 5h2v3H6v2H4v5H2V9h2V7h2zM12 5h2v2h2v2h2v3h-2v-2h-2V8h-2z'],
    [azure, 'M4 12h12v4h-2v1H6v-1H4z'],
    [ice, 'M4 11h4v1h5v-2h3v3h-4v1H7v-1H4zM9 7h2v2H9z'],
    [amber, 'M5 1h10v3H5z'],
    [ivory, 'M5 1h6v1H5zM5 10h2v2H5zM16 3h2v2h-2zM1 5h2v2H1z']),
  soulHarvest: paint(
    [teal, 'M2 7h2V5h2V3h4v2h2v2h1v6h-2v2H9v2H6v2H1v-2h2v-2h1v-2H2z'],
    [mint, 'M2 7h2V5h2V4h4v2h1v5H9v2H7v2H4v-3H2z'],
    [ink, 'M4 7h2v3H4zM8 7h2v3H8z'],
    [amber, 'M14 2h2v16h-2z'],
    [steel, 'M8 0h10v3h-7V2H7v1H4V2h2V1h2zM17 3h1v3h-1z'],
    [ivory, 'M8 0h9v1H8zM4 5h4v1H4zM1 17h3v1H1z']),
  bloodSacrifice: paint(
    ['b7673c', 'M3 9h14v3h-2v2h-3v3h3v2H5v-2h3v-3H5v-2H3z'],
    [amber, 'M2 8h16v2H2zM4 10h3v2h3v5H8v-3H6v-2H4zM5 17h9v1H5z'],
    [ruby, 'M9 0h2v2h2v3h1v3h-2v2H8V8H6V5h1V3h2zM2 3h2v2H2zM16 2h2v2h-2z'],
    ['ff6661', 'M9 1h2v4h1v2H7V5h1V3h1z'],
    [ivory, 'M2 8h4v1H2zM5 17h4v1H5zM8 4h2v2H8z']),
  spellEcho: paint(
    [plum, 'M1 9h2V7h2V4h2v3h2v2h2v2H9v2H7v3H5v-3H3v-2H1z'],
    [lilac, 'M5 9h2V7h2V4h2v3h2v2h2v2h-2v2h-2v3H9v-3H7v-2H5z'],
    [ivory, 'M9 9h2V7h2V3h2v4h2v2h3v2h-3v2h-2v4h-2v-4h-2v-2H9zM3 1h2v2H3zM17 15h2v2h-2z'],
    [amber, 'M13 9h2v2h-2z']),
  phoenix: paint(
    [ruby, 'M0 1h2v3h3v2h2v3h6V6h2V4h3V1h2v7h-2v3h-3v2h-3v3h-1v4H9v-4H8v-3H5v-2H2V8H0z'],
    [ember, 'M0 1h2v3h3v2h2v2h6V6h2V4h3V1h2v4h-2v3h-2v2h-3v2h-2v5H9v-5H7v-2H4V8H2V5H0zM5 15h2v3H5zM13 15h2v3h-2z'],
    [amber, 'M0 1h2v2h2v2H2V4H0zM20 1h-2v2h-2v2h2V4h2zM8 3h4v2h2v1h-3v3h3v2h-3v3H9v-3H6V9h3V6H8z'],
    [ivory, 'M8 3h3v1H8zM9 8h2v4H9zM4 6h2v2H4zM14 6h2v2h-2z']),
} satisfies Record<Ability, string>

const ranks = paint(
  [teal, 'M0 12h5v6H0zM15 12h5v6h-5zM6 9h8v9H6z'],
  [mint, 'M0 12h5v2H0zM15 12h5v2h-5zM6 9h8v3H6z'],
  [amber, 'M0 6h5v5H0zM15 6h5v5h-5zM7 2h6v6H7z'],
  [ivory, 'M0 6h4v1H0zM15 6h4v1h-4zM7 2h5v2H7z'])
const blade = paint(
  [steel, 'M5 11h2V9h2V7h2V5h2V3h2V1h4v5h-2v2h-2v2h-2v2H9v2H5z'],
  [ivory, 'M5 11h2V9h2V7h2V5h2V3h2V1h4v2h-2v2h-2v2h-2v2h-2v2H9v2H5z'],
  [amber, 'M3 9h3v2h2v2h2v2h2v3H9v-2H7v-1H5v2H3v2H0v-3h2v-2h2v-2H3z'])
const shield = paint(
  [amber, 'M9 1h2v1h4v1h4v8h-2v3h-2v2h-2v2h-2v1H9v-1H7v-2H5v-2H3v-3H1V3h4V2h4z'],
  [teal, 'M8 4h4v1h5v5h-2v3h-2v2h-2v2H9v-2H7v-2H5v-3H3V5h5z'],
  [mint, 'M8 4h2v12H9v-1H7v-2H5v-3H3V5h5z'])
const target = paint(
  [ember, 'M5 2h10v3h3v10h-3v3H5v-3H2V5h3z'],
  [ink, 'M6 6h8v8H6z'],
  [ivory, 'M8 0h4v5H8zm0 15h4v5H8zM0 8h5v4H0zm15 0h5v4h-5zM8 8h4v4H8z'])
const arrows = paint(
  [mint, 'M0 5h10v2H0zm3 8h7v2H3zM1 9h5v2H1z'],
  [ivory, 'M8 9h6V5h2v2h2v2h2v2h-2v2h-2v2h-2v-4H8z'],
  [amber, 'M6 7h3v2h2v2H9v2H6z'])
const flame = paint(
  [ember, 'M2 9h3V6h3V1h3v3h3v5h2V7h2v8h-2v2h-3v2H6v-2H4v-2H2z'],
  [amber, 'M6 11h3V7h2v4h2v3h2v2h-3v2H8v-2H6z'],
  [ivory, 'M9 13h2v4H9z'])
const boot = paint(
  [mint, 'M0 4h6v2H0zm2 4h4v2H2zm-2 4h5v2H0z'],
  ['b56639', 'M8 2h8v4h-2v6h3v2h2v4H6v-6h2z'],
  [amber, 'M7 2h10v3H7zm0 8h7v2H7zm-2 6h14v2H5z'],
  [ivory, 'M9 9h3v4H9z'])
const area = paint(
  [azure, 'M1 1h7v2H3v5H1zM12 1h7v7h-2V3h-5zM1 12h2v5h5v2H1zM17 12h2v7h-7v-2h5z'],
  [ice, 'M7 5h6v2h2v6h-2v2H7v-2H5V7h2z'],
  [ivory, 'M7 5h5v2H7zM5 7h2v3H5z'])
const wings = paint(
  [azure, 'M0 2h2v2h3v2h3v2h4V6h3V4h3V2h2v7h-2v3h-3v3h-2v3H7v-3H5v-3H2V9H0z'],
  [ice, 'M0 2h2v2h3v2h3v4H6V8H3V7H0zM20 2h-2v2h-3v2h-3v4h2V8h3V7h3zM2 9h3v2h2v2H5v-2H2zM18 9h-3v2h-2v2h2v-2h3z'],
  [ivory, 'M8 9h4v7H8zM0 2h2v2H0zM18 2h2v2h-2z'])
const hourglass = paint(
  [steel, 'M4 4h2v3h2v2h4V7h2V4h2v4h-2v4h2v4h-2v-3h-2v-2H8v2H6v3H4v-4h2V8H4z'],
  [amber, 'M3 1h14v3H3zM3 16h14v3H3zM7 6h6v2H7zM8 8h4v2H8zM9 13h2v1h2v2H7v-2h2z'],
  [ivory, 'M3 1h10v1H3zM3 16h7v1H3zM9 10h2v2H9z'])
const dazzle = paint(
  [ember, 'M2 2h3v3H2zM15 2h3v3h-3zM2 15h3v3H2zM15 15h3v3h-3z'],
  [amber, 'M8 0h4v5h3v3h5v4h-5v3h-3v5H8v-5H5v-3H0V8h5V5h3z'],
  [ivory, 'M8 5h4v3h3v4h-3v3H8v-3H5V8h3z'])
const fangs = paint(
  [ruby, 'M2 4h16v12h-2v2H4v-2H2z'],
  [ink, 'M4 6h12v8H4z'],
  [ivory, 'M2 4h5v5H6v3H4V9H2zM13 4h5v5h-2v3h-2V9h-1zM8 4h4v3H8zM6 12h2v4H5v-2h1zM12 12h2v2h1v2h-3z'])
const pairedCare = paint(
  [teal, 'M1 7h3V4h3v3h3v3H7v3H4v-3H1z'],
  [mint, 'M10 10h3V7h3v3h3v3h-3v3h-3v-3h-3z'],
  [ivory, 'M1 7h3V4h3v1H5v3H1zM10 10h3V7h3v1h-2v3h-4z'])
const swarm = paint(
  [ember, 'M1 4h3v3H1zM8 3h4v4H8zM16 4h3v3h-3z'],
  [amber, 'M3 9h3v3H3zM14 9h3v3h-3zM8 9h4v3H8z'],
  [ivory, 'M6 14h8v2h-2v2H8v-2H6z'])
const poison = paint(
  [teal, 'M5 2h10v2h2v2h2v6h-4v3h-2v3H7v-3H5v-3H1V6h2V4h2z'],
  ['c2ec6c', 'M5 2h9v2h2v3h1v4h-4v4H7v-4H3V5h2z'],
  [ink, 'M4 7h4v4H4zM12 7h4v4h-4zM9 11h2v2H9z'],
  [ivory, 'M5 2h7v1H5zM3 4h2v3H3z'])

type StatKeys<T> = T extends object ? keyof T : never
type Rosters = typeof unitTracks[keyof typeof unitTracks]
type Stat = 'limit' | StatKeys<Rosters[keyof Rosters] | typeof spellTracks[Spell]>

const training = {
  limit: ranks, health: passives.vitality, shieldDurability: shield, coverWidth: area, lastStand: passives.phoenix,
  woodDamage: blade, torches: flame, range: target, firingRate: arrows, fireArrows: flame, skyHunter: wings,
  healing: spells.healing, secondAlly: pairedCare, deathPulse: spells.shockWave, speed: boot, chargeDamage: blade,
  knockback: spells.shockWave, pierce: arrows, breachDamage: passives.sappers, roof: shield, silence: spells.timeStop,
  damage: blade, fragments: dazzle, burningShots: spells.fireball, wings, cleave: blade, sacredGround: spells.healing,
  blind: dazzle, pillar: spells.resurrection, backstab: target, spines: spells.arrowStorm, poison,
  sprint: arrows, execute: poison, armorDamage: blade, exposure: target, interrupt: spells.timeStop,
  sweep: spells.shockWave, firstHit: dazzle, abduction: wings, blastRadius: area, ignite: flame, stone: passives.sappers,
  capacity: fangs, digestion: hourglass, swallow: swarm, feast: spells.healing, hellfire: flame,
  burningGround: spells.fireball, bloodHarvest: passives.bloodSacrifice, fissures: spells.earthquake, gates: spells.portal,
  radius: area, cooldown: passives.regeneration, split: spells.armageddon, density: swarm, length: arrows, strength: shield,
  duration: hourglass, distance: arrows, count: ranks,
} satisfies Record<Stat, string>

const emblems = {
  ...spells, ...passives,
  owned: paint([mint, 'M1 9h4v3h3V9h3V6h3V3h5v5h-3v3h-3v3h-3v3H6v-2H4v-2H1z']),
}

export function emblem(id: Ability | Spell | Upgrade | 'owned'): string {
  const icon = Object.hasOwn(emblems, id)
    ? emblems[id as keyof typeof emblems]
    : training[id.split('.').at(-2) as Stat]
  if (typeof icon !== 'string') throw new RangeError(`Missing emblem for ${id}`)
  return `<svg viewBox="0 0 20 20" aria-hidden="true">${icon}</svg>`
}
