import { blockSeconds, sampleRate, type Landscape, type Piece } from '../music-score.ts'

const size = sampleRate * blockSeconds
const frequencies = [95, 185, 375, 755, 1470, 2850, 5530, 8720]
const spectra: Record<Landscape, number[]> = {
  rain: [.21, .78, .62, .49, .5, .5, .47, .16],
  shore: [.98, .37, .31, .4, .37, .31, .21, .08],
  stream: [.02, .04, .14, .42, .67, .55, .31, .08],
  fire: [1.26, 1.21, .51, .18, .065, .037, .018, .005],
  birds: [.57, .44, .28, .18, .13, .14, .1, .036],
  crickets: [.48, .36, .25, .12, .08, .063, .07, .035],
}
const levels = { rain: .59, shore: .66, stream: .82, fire: .59, birds: .62, crickets: .67 }
const tau = 2 * Math.PI
const ease = (x: number) => x * x * (3 - 2 * x)

export type Recording = { samples: Float32Array, rate: number }
export type Track = { piece: Piece, main: Recording, background?: Recording }

export function renderBlock({ piece, main, background }: Track, random: () => number) {
  const { primary, companion, density } = piece
  const range = (min: number, max: number) => min + random() * (max - min)
  const left = new Float32Array(size), right = new Float32Array(size)
  const strength = new Float32Array(size), foam = new Float32Array(size)

  if (primary === 'shore') {
    // Foam arrives after the low swell and disperses sooner.
    for (let t = -7; t < blockSeconds; t += range(3.2, 6.6)) {
      const span = range(5, 9), force = range(.5, 1.35), peak = range(.23, .48)
      for (let k = Math.max(0, Math.ceil(t * sampleRate)); k < Math.min(size, (t + span) * sampleRate); k++) {
        const u = (k / sampleRate - t) / span
        strength[k] += ease(u < peak ? u / peak : (1 - u) / (1 - peak)) * force
        const f = Math.max(0, u - peak + .12)
        foam[k] += force * ease(f < .13 ? f / .13 : Math.max(0, 1 - (f - .13) / .49))
      }
    }
  } else {
    let v = .83
    for (let k = 0; k < size;) {
      const next = range(.48, 1.33), span = Math.floor(sampleRate * range(1.7, 6.2))
      for (let j = 0; j < span && k < size; j++, k++) strength[k] = .4 + .68 * (v + (next - v) * ease(j / span))
      v = next
    }
  }

  // Broad, overlapping bands follow the weather together but fluctuate independently.
  frequencies.forEach((hz, band) => {
    const w = tau * hz / sampleRate, alpha = Math.sin(w) / 3.35
    const p = alpha / (1 + alpha), q = 2 * Math.cos(w) / (1 + alpha), s = 2 * p - 1
    const level = spectra[primary][band] * .028 * Math.sqrt(3 / p)
    const share = band < 2 ? .83 : .34, spread = Math.sqrt(1 - share * share)
    let a = 0, b = 0, c = 0, d = 0, l = 0, m = 0, r = 0, h = 0
    let v = .88
    for (let k = 0; k < size;) {
      const next = range(.68, 1.22), span = Math.floor(sampleRate * range(.09, 1.05))
      for (let j = 0; j < span && k < size; j++, k++) {
        const x = 2 * random() - 1, y = (2 * random() - 1) * spread + share * x
        const u = p * (x - b) + q * l + s * m, z = p * (y - d) + q * r + s * h
        b = a; a = x; d = c; c = y; m = l; l = u; h = r; r = z
        const weather = primary !== 'shore' ? strength[k] : .185 + (band < 3 ? strength[k] : .19 * strength[k] + foam[k])
        const gain = level * (v + (next - v) * ease(j / span)) * weather
        left[k] += gain * l
        right[k] += gain * r
      }
    }
  })

  function rustle(start: number, span: number, volume: number, pan: number, brightness: number) {
    let high = 0, low = 0
    const length = span * sampleRate
    for (let j = 0; j < length && start + j < size; j++) {
      high += brightness * (random() * 2 - 1 - high)
      low += brightness * .22 * (high - low)
      const u = j / length, envelope = u < .09 ? u / .09 : (1 - u) / .91
      const x = (high - low) * volume * envelope * envelope
      left[start + j] += x * (1 - pan)
      right[start + j] += x * (1 + pan)
    }
  }

  if (primary === 'rain' || primary === 'shore' || primary === 'stream') {
    const rate = { rain: 440, shore: 210, stream: 650 }[primary] * density
    for (let t = 0; t < blockSeconds; t += -Math.log(1 - random()) / rate) {
      const start = Math.floor(t * sampleRate), pan = range(-.88, .88), force = random() ** 3
      const gain = primary === 'shore' ? .08 + foam[start] : strength[start]
      if (primary === 'stream') {
        const hz = 640 * 2 ** range(0, 3.2), length = sampleRate * range(14, 50) / hz
        const rise = range(.04, .31), decay = Math.exp(-5 / length)
        let phase = 0, amplitude = (.003 + force * .069) * gain * .87
        for (let j = 0; j < length && start + j < size; j++) {
          phase += tau * hz / sampleRate * (1 + rise * j / length)
          const x = Math.sin(phase) * amplitude * Math.min(1, j * 18 / length)
          amplitude *= decay
          left[start + j] += x * (1 - pan)
          right[start + j] += x * (1 + pan)
        }
      } else {
        rustle(start, range(.016, .095), (.015 + force * .23) * gain * (primary === 'rain' ? .24 : .39), pan, range(.19, .91))
      }
    }
  } else if (primary === 'fire' || primary === 'birds') {
    for (let t = 0; t < blockSeconds; t += range(.01, .13) / density) {
      const fire = primary === 'fire'
      rustle(Math.floor(t * sampleRate), fire ? .068 : .19, fire ? .13 * random() ** 3 : .036 * random(), range(-.7, .7), .48)
    }
  }

  function scatter(name: Landscape, { samples, rate }: Recording, level: number) {
    for (let t = range(0, 1); t < blockSeconds;) {
      const at = Math.floor(t * sampleRate)
      const length = Math.floor(samples.length * range(.47, .96))
      const step = rate / sampleRate * range(.89, 1.09)
      const head = Math.floor(random() * (samples.length - length)), span = Math.floor((length - 2) / step)
      const pan = range(-.47, .47), gain = levels[name] * level * range(.79, 1.2)
      for (let j = 0; j < span && at + j < size; j++) {
        const pos = head + j * step, k = Math.floor(pos)
        const x = (samples[k] + (pos - k) * (samples[k + 1] - samples[k])) * gain
          * ease(Math.min(1, j / (span * .21), (span - j) / (span * .28)))
        left[at + j] += x * (1 - pan)
        right[at + j] += x * (1 + pan)
      }
      t += span / sampleRate + (name === 'birds' ? range(.63, 2.1) : range(-.27, .67))
    }
  }
  scatter(primary, main, 1)
  if (companion && background) scatter(companion, background, range(.24, .58))

  // Match loudness across textures while leaving space for the battle.
  let power = 0, peak = 0
  for (const channel of [left, right]) {
    let low = 0, air = 0
    for (const x of channel) {
      low += .016 * (x - low)
      air += .32 * (x - air)
      power += (x - low + .5 * (x - air)) ** 2
      peak = Math.max(peak, Math.abs(x))
    }
  }
  const gain = Math.min(.65 / peak, .043 / Math.sqrt(power / (2 * size)))
  for (const channel of [left, right]) {
    for (let k = 0; k < size; k++) channel[k] = .75 * Math.tanh(gain * channel[k] / .75)
  }
  return { left, right }
}
