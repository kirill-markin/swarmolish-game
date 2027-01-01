import { random } from './random.ts'
import type { Impact } from './world.ts'

export const sampleRate = 24000
export const variants = 5
export type ActionSound = 'summon' | 'recall' | 'capture' | 'order'

const duration: Record<Impact | ActionSound, number> = {
  bladeStone: .19, bladeArmor: .21, bladeWood: .17,
  arrowStone: .13, arrowArmor: .15, arrowWood: .14,
  clawStone: .17, clawArmor: .18, clawWood: .16,
  slam: .32, blast: .48, breach: .45, collapse: .78,
  summon: .3, recall: .48, capture: .31, order: .11,
}

export function renderImpact(kind: Impact | ActionSound, variant: number) {
  const rand = random(712 + variant * 17389)
  const samples = new Float32Array(sampleRate * duration[kind])
  const size = .88 + .24 * variant / (variants - 1)
  const ring = .78 + rand(45) / 100
  const texture = .7 + rand(61) / 100

  // A short resonant mode plus filtered grit. Times are in milliseconds.
  function layer(start: number, decay: number, hz: number, tone: number, noise: number, brightness: number) {
    const offset = Math.round(start * sampleRate / 1000)
    const lifetime = decay * ring * sampleRate / 1000
    const length = Math.min(samples.length - offset, Math.ceil(6 * lifetime))
    const fall = Math.exp(-1 / lifetime)
    const step = 2 * Math.PI * hz / sampleRate
    const rise = 18 + rand(29), filter = brightness * texture
    let grit = 0, envelope = 1
    for (let i = 0; i < length; i++) {
      grit += filter * (rand(2000) / 1000 - 1 - grit)
      const attack = Math.min(1, i / rise)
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

  if (kind === 'summon') {
    // Let the portal open by separating two low voices and brightening the turbulence.
    const step = 2 * Math.PI * 92 * size / sampleRate
    const overtone = rand(2) ? 2 : 1.5
    const drift = .035 + rand(81) / 1000
    const tilt = rand(151) / 100 - .75
    let air = 0, body = 0
    for (let i = 0; i < samples.length; i++) {
      const t = i / samples.length, phase = step * i
      air += texture * (.045 + .17 * t) * (rand(2000) / 1000 - 1 - air)
      body += .105 * (air - body)
      const hum = Math.sin(phase) + .58 * ring * Math.sin(phase * (overtone + drift * t))
      const swell = t * (1 - t) ** 2 * (1 + tilt * (2 * t - 1))
      samples[i] = swell * (hum + 5 * texture * body)
    }
  } else if (kind === 'recall') {
    // A breath through a moving resonance, leaving a faint, sustained overtone.
    const step = 2 * Math.PI * 241 * size / sampleRate
    const tilt = rand(151) / 100 - .75
    const shimmer = .1 + rand(24) / 100
    const overtone = rand(2) ? 1.503 : 1.337
    const drift = .009 + rand(19) / 1000
    let low = 0, breath = 0
    for (let i = 0; i < samples.length; i++) {
      const t = i / samples.length, phase = step * i
      const frequency = (.23 - (.1 + tilt * .09) * t) * texture
      low += frequency * breath
      breath += frequency * (rand(2000) / 1000 - 1 - low - .74 * breath)
      const veil = Math.sin(phase * (1 - drift * t)) + .44 * Math.sin(phase * (overtone + drift * t)) + shimmer * Math.sin(phase * 2.01)
      const fade = 1 - t
      const swell = t * fade * fade * (1 + tilt * (2 * t - 1))
      samples[i] = swell * (fade * low + (.025 + .31 * t) * ring * veil)
    }
  } else if (kind === 'capture') {
    // A flag snapping open, followed by the staff landing.
    layer(0, 38, 250, .1, 1.5, .24)
    layer(42 + rand(21), 23, 410, .15, 1.6, .39)
    const landing = 110 + rand(31)
    layer(landing, 35, 123 * size, .73, 1.4, .11)
    layer(landing + 4, 22, 440 * size, .3, .64, .22)
  } else if (kind === 'order') {
    layer(0, 18, 192 * size, .49, 1.1, .16)
    layer(1 + rand(6), 9, 430 * size, .23, .73, .3)
  } else if (kind === 'collapse' || kind === 'breach') {
    const scale = kind === 'collapse' ? 1 : .55
    layer(0, 105 * scale, 68 * size / scale, .26, 3.8, .055)
    layer((26 + rand(40)) * scale, 150 * scale, 115 * size, .12, 2.4, .11)
    debris(14 + rand(9), 600 * scale)
  } else if (kind === 'blast') {
    layer(0, 16, 170 * size, .2, 1.6, .48)
    layer(3, 70, 71 * size, .46, 3.6, .06)
    layer(19 + rand(38), 87, 105 * size, .08, 1.5, .13)
  } else if (kind === 'slam') {
    layer(0, 44, 99 * size, .67, 2.1, .1)
    layer(4, 17, 231 * size, .32, .9, .32)
    debris(3, 103)
  } else {
    const arrow = kind.startsWith('arrow')
    if (kind.startsWith('claw')) {
      layer(0, 25, 106 * size, .67, 1.7, .085)
      for (let i = 0; i < 3; i++) layer(11 + i * 13, 9, 280 + rand(210), .08, .42, .52)
    } else if (arrow) {
      layer(0, 7, 620 * size, .31, .88, .54)
      layer(4, 15, 320 * size, .24, .65, .21)
    } else {
      layer(0, 18 + rand(9), 178 * size, .37, 1.35, .19)
      layer(2, 9, 435 * size, .22, .94, .38)
    }
    if (kind.endsWith('Armor')) {
      layer(1, arrow ? 21 : 37, 940 * size, .19, .45, .55)
      layer(2, 15 + rand(12), 1490 + rand(450), .095, .23, .62)
    } else if (kind.endsWith('Wood')) {
      layer(1, 23, 312 * size, .46, .21, .22)
      layer(3, 12, 763 * size, .25, .14, .31)
      layer(20 + rand(21), 7, 620 + rand(340), .15, .55, .51)
    } else {
      debris(arrow ? 2 : 3 + rand(4), arrow ? 62 : 118)
    }
  }

  let peak = 0
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]))
  for (let i = 0; i < samples.length; i++) samples[i] *= Math.min(1, (samples.length - 1 - i) / 240) / peak
  return samples
}
