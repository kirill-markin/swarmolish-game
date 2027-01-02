import { defaultPlayerColor, type PlayerColor } from './player-color.ts'

export const playerColors = {
  yellow: defaultPlayerColor, amber: '#ffac54', coral: '#ff9087', pink: '#ff96cd', lilac: '#e5afff', violet: '#b7a3ff',
  blue: '#8cabff', sky: '#77ceff', cyan: '#68ebed', mint: '#6be7af', green: '#96e46d', lime: '#d9ee67',
} as const satisfies Record<string, PlayerColor>
