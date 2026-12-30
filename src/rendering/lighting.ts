import { projection } from '../world-core.ts'

export const shadowInk = '#29223c'
export const castX = (height: number) => Math.round(height * .4)
export const castY = (height: number) => Math.round(height * .4 * projection)
