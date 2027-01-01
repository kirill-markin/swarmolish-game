import { random } from './random.ts'

const layers = {
  rain: ['fire', 'birds', 'stream'],
  shore: ['crickets', 'birds'],
  stream: ['birds', 'rain', 'crickets'],
  fire: ['rain', 'crickets', 'shore'],
  birds: ['stream', 'rain'],
  crickets: ['fire', 'shore', 'stream'],
} as const

export type Landscape = keyof typeof layers
export const blockSeconds = 10
export const overlap = 1
export const sampleRate = 24000

export type Piece = {
  primary: Landscape
  companion?: Landscape
  blocks: number
  density: number
  tonic: number
  motif: readonly number[]
  tempo: number
}

const motifs = [[0, 2, 3], [2, 4, 3], [3, 1, 2], [4, 2], [2, 1, 0], [1, 3, 4, 2]]

export function createComposer(seed: number) {
  const rand = random(seed)
  const pick = <T>(a: readonly T[]): T => a[rand(a.length)]
  const remaining: Landscape[] = []
  let previous: Landscape | undefined

  return function compose(): Piece {
    if (!remaining.length) remaining.push(...Object.keys(layers) as Landscape[])
    const primary = pick(remaining.filter(name => name !== previous))
    remaining.splice(remaining.indexOf(primary), 1)
    previous = primary
    return {
      primary,
      companion: rand(3) ? pick<Landscape>(layers[primary]) : undefined,
      // Adjacent blocks overlap inside a piece. Different pieces fade through silence.
      blocks: 7 + rand(13),
      density: .73 + rand(57) / 100,
      tonic: pick([130.81, 146.83, 164.81, 174.61, 196]),
      motif: rand(3) ? pick(motifs) : [],
      tempo: .78 + rand(48) / 100,
    }
  }
}
