import { random } from './random.ts'
import type { ImpactCounts } from './world.ts'

export type Impact = keyof ImpactCounts
export const sampleRate = 24000
export const variants = 5

const duration = {
  bladeStone: .19, bladeArmor: .21, arrowStone: .13, arrowArmor: .15,
  slam: .32, blast: .48, breach: .45, collapse: .78,
}

export function renderImpact(kind: Impact, variant: number) {
  const rand = random(712 + variant * 17389)
  const samples = new Float32Array(sampleRate * duration[kind])
  const size = .82 + rand(370) / 1000

  // A short resonant mode plus filtered grit. Times are in milliseconds.
  function layer(start: number, decay: number, hz: number, tone: number, noise: number, brightness: number) {
    const offset = Math.round(start * sampleRate / 1000)
    const length = Math.min(samples.length - offset, Math.ceil(6 * decay * sampleRate / 1000))
    const fall = Math.exp(-1000 / (decay * sampleRate))
    const step = 2 * Math.PI * hz / sampleRate
    let grit = 0, envelope = 1
    for (let i = 0; i < length; i++) {
      grit += brightness * (rand(2000) / 1000 - 1 - grit)
      const attack = Math.min(1, i / 32)
      samples[offset + i] += attack * envelope * (tone * Math.sin(step * i) + noise * grit)
      envelope *= fall
    }
  }

  function debris(count: number, span: number) {
    for (let i = 0; i < count; i++) {
      const t = (i + rand(100) / 100) / count
      const weight = (1 - t) * (.5 + rand(70) / 100)
      layer(8 + t * span, 6 + rand(15), 180 + rand(850), .12 * weight, .86 * weight, .18 + rand(30) / 100)
    }
  }

  if (kind === 'collapse' || kind === 'breach') {
    const scale = kind === 'collapse' ? 1 : .55
    layer(0, 105 * scale, 68 * size / scale, .26, 3.8, .055)
    layer(45 * scale, 150 * scale, 115 * size, .12, 2.4, .11)
    debris(14 + rand(9), 600 * scale)
  } else if (kind === 'blast') {
    layer(0, 16, 170 * size, .2, 1.6, .48)
    layer(3, 70, 71 * size, .46, 3.6, .06)
    layer(37, 87, 105 * size, .08, 1.5, .13)
  } else if (kind === 'slam') {
    layer(0, 44, 99 * size, .67, 2.1, .1)
    layer(4, 17, 231 * size, .32, .9, .32)
    debris(3, 103)
  } else {
    const arrow = kind === 'arrowStone' || kind === 'arrowArmor'
    const armor = kind === 'bladeArmor' || kind === 'arrowArmor'
    if (arrow) {
      layer(0, 7, 620 * size, .31, .88, .54)
      layer(4, 15, 320 * size, .24, .65, .21)
    } else {
      layer(0, 18 + rand(9), 178 * size, .37, 1.35, .19)
      layer(2, 9, 435 * size, .22, .94, .38)
    }
    if (armor) {
      layer(1, arrow ? 21 : 37, 940 * size, .19, .45, .55)
      layer(2, 15 + rand(12), 1490 + rand(450), .095, .23, .62)
    } else {
      debris(arrow ? 2 : 3 + rand(4), arrow ? 62 : 118)
    }
  }

  let peak = 0
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]))
  for (let i = 0; i < samples.length; i++) samples[i] *= Math.min(1, (samples.length - 1 - i) / 240) / peak
  return samples
}
