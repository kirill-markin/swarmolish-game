import type { LegendarySpell, Spell } from './content/spells.ts'
import { sampleRate } from './impacts.ts'
import { random } from './random.ts'

export type SpellVoice = Exclude<Spell, LegendarySpell> | 'flight' | 'shatter'
export const spellVariants = 3

const duration: Record<SpellVoice, number> = {
  flight: 330, fireball: 740, shockWave: 460, arrowStorm: 370, giantsFist: 530,
  earthquake: 600, tornado: 680, iceWall: 470, shatter: 380, protectiveDome: 610,
  healing: 650, portal: 600, resurrection: 810, timeStop: 570,
}

export function spellVoice(kind: SpellVoice, variant: number) {
  const ms = sampleRate / 1000
  const samples = new Float32Array(duration[kind] * ms)
  const rand = random(712 + duration[kind] + variant * 17389)
  // Darker resonances linger. Keep pitched layers in tune while shifting the noisy ones further.
  const color = variant - 1
  const tail = 1 - .15 * color

  // Times in ms. With zero damping the resonator rings as a pure tone.
  function layer(start: number, rise: number, decay: number, from: number, to: number, gain: number, width: number) {
    const at = start * ms, attack = rise * ms
    const length = Math.min(samples.length - at, attack + 5 * decay * tail * ms)
    const fall = Math.exp(-1 / (ms * decay * tail))
    const tuning = Math.PI / sampleRate * (1 + color * (width ? .15 : .018))
    let frequency = 2 * Math.sin(tuning * from)
    const drift = (2 * Math.sin(tuning * to) - frequency) / length
    let low = width ? 0 : -1, band = 0, level = gain
    for (let i = 0; i < length; i++) {
      const input = width ? rand(2000) / 1000 - 1 : 0
      low += frequency * band
      band += frequency * (input - low - width * band)
      samples[at + i] += band * (i < attack ? gain * i / attack : level)
      if (i >= attack) level *= fall
      frequency += drift
    }
  }

  function tone(start: number, rise: number, decay: number, from: number, to: number, gain: number) {
    layer(start, rise, decay, from, to, gain * (.82 + rand(37) / 100), 0)
  }

  function scatter(count: number, span: number, pitch: number, decay: number) {
    for (let i = 0; i < count; i++) {
      const t = (i + rand(100) / 100) / count
      const hz = pitch + rand(pitch)
      layer(8 + Math.floor(span * t), 1, decay, hz, hz * .8, .7 * (1 - t), .55)
    }
  }

  switch (kind) {
    case 'flight':
      layer(0, 269, 35, 1550, 330, 2, .8)
      layer(28, 265, 22, 420, 120, 2, .25)
      break
    case 'fireball':
      layer(0, 2, 22, 1600, 410, 1.4, .94)
      layer(2, 12, 144, 210, 48, 5, .82)
      tone(0, 5, 65, 110, 31, .68)
      layer(42, 55, 165, 490, 1060, 1.1 + .22 * color, 1)
      layer(52 + rand(54), 15, 157, 125, 45, 4.1, .84)
      scatter(22 + 5 * color, 684, 1440, 4)
      break
    case 'shockWave':
      tone(0, 6, 79, 137, 34, 1)
      layer(0, 42, 72, 800, 95, 2, .85)
      layer(73, 35, 60, 170, 52, 4, .51)
      break
    case 'giantsFist':
      tone(0, 3, 60, 77, 65, .76)
      layer(0, 2, 40, 440, 310, 3, .92)
      layer(12, 5, 90, 112, 90, 4, .55)
      scatter(12, 370, 560, 13)
      break
    case 'arrowStorm': {
      const count = 4 + color
      for (let i = 0; i < count; i++) {
        const start = Math.floor(i * 190 / (count - 1)) + rand(16)
        const flight = 51 + rand(26)
        layer(start, flight, 10, 1780 + rand(820), 630, .24, .12)
        layer(start + flight + 12, 1, 17, 410 + rand(540), 280, 1 + rand(61) / 100, .74)
      }
      break
    }
    case 'earthquake':
      layer(0, 85 + color * 50, 365, 92, 48, 6 - color, .9)
      layer(135 + rand(230), 29, 104, 170, 104, 2.4, .65)
      scatter(9 + 2 * color, 450, 340, 23)
      break
    case 'tornado':
      layer(0, 170 - 95 * color, 350, 162, 390, 2.8, .7)
      layer(28 + rand(90), 225 + 95 * color, 160, 850, 330, .72, .12)
      scatter(6, 480, 650, 9)
      break
    case 'iceWall':
    case 'shatter': {
      const breaking = kind === 'shatter'
      layer(0, breaking ? 2 : 86, 56, breaking ? 2400 : 510, 1660, 1.3, .8)
      for (let i = 0; i < 8; i++) {
        const hz = 850 + rand(2350)
        tone(breaking ? rand(77) : i * 33, 2, 45, hz, hz * 1.01, .23)
      }
      break
    }
    case 'protectiveDome':
      layer(0, 75, 62, 225, 1250, 1.2, .72)
      for (const hz of [256, 511, 516, 1150]) tone(18 + rand(52), 82, 138, hz, hz, .11)
      break
    case 'healing':
      layer(0, 128, 84, 1250, 920, .74, .94)
      tone(0, 62, 163, 295, 296, .24)
      tone(44, 115, 126, 443, 447, .14)
      tone(115, 96, 122, 891, 885, .07)
      break
    case 'portal':
      layer(0, 170, 75, 740, 130, 1, .34)
      tone(0, 105, 163, 83, 91, .44)
      tone(24, 136, 88, 173, 141, .35)
      break
    case 'resurrection':
      layer(0, 310, 122, 240, 1020, .86, .36)
      for (const hz of [119, 178, 281]) tone(rand(160), 215, 152, hz, hz * 1.04, .18)
      break
    case 'timeStop':
      layer(0, 348, 5, 1940, 136, .72, .7)
      for (const hz of [387, 404]) tone(0, 355, 10, hz, 169, .28)
      layer(370, 2, 23, 1024, 600, .48, .24)
      break
  }

  let peak = 0
  for (let i = 0; i < samples.length; i++) {
    samples[i] *= Math.min(1, (samples.length - 1 - i) / (20 * ms))
    peak = Math.max(peak, Math.abs(samples[i]))
  }
  for (let i = 0; i < samples.length; i++) samples[i] /= peak
  return samples
}
