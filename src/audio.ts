import { preferences } from './preferences.ts'
import { renderImpact, sampleRate, variants } from './impacts.ts'
import type { Calm } from './warm-up.ts'
import type { Impact, Impacts, Point, View } from './world.ts'
import { projection } from './world-core.ts'

const volume = {
  bladeStone: .14, bladeArmor: .105, arrowStone: .095, arrowArmor: .08,
  slam: .19, blast: .22, breach: .2, collapse: .26,
}
const kinds = Object.keys(volume) as Impact[]
const heavy = (kind: Impact) => kind === 'breach' || kind === 'blast' || kind === 'slam'

export type BattleSounds = { origin: Point, impacts: Impacts }
export type Camera = { site: Point, view: View, width: number }

export function listener({ site, view, width }: Camera) {
  const x = site.x + view.w / 2 - view.cx
  const y = site.y * projection + view.h / 2 - view.cy
  const scaleX = 1.25 / view.w, scaleY = 1.25 / view.h
  const zoomGain = Math.min(1, width / view.w / 2) ** 2
  return (wx: number, wy: number) => {
    const dx = (wx - x) * scaleX, dy = (wy * projection - y) * scaleY
    const fade = Math.max(0, 1 - dx * dx - dy * dy)
    return zoomGain * fade * fade
  }
}

function shuffleBag() {
  const bag = Array.from({ length: variants }, (_, i) => i)
  let remaining = variants
  return () => {
    // At refill the last draw is at index zero. Exclude it from the first draw.
    const first = remaining === 0 ? 1 : 0
    if (!remaining) remaining = variants
    const index = first + Math.floor(Math.random() * (remaining - first))
    const variant = bag[index]
    bag[index] = bag[--remaining]
    bag[remaining] = variant
    return variant
  }
}

export function createMix() {
  const bags = new Map<Impact, () => number>()
  let nextHit = 0, nextHeavy = 0, nextCollapse = 0
  let lastHit: Impact | undefined
  let lastTime = -Infinity

  return (battles: readonly BattleSounds[], hear: ReturnType<typeof listener>, time: number) => {
    let kind: Impact | undefined
    let x = 0, y = 0, count = 0, best = 0
    for (const event of kinds) {
      const loud = heavy(event)
      const collapse = event === 'collapse'
      if (time < (collapse ? nextCollapse : loud ? nextHeavy : nextHit)) continue
      let nearest = 0, px = 0, py = 0, audible = 0
      for (const { origin, impacts } of battles) {
        const points = impacts[event]
        if (!points) continue
        for (let i = 0; i < points.length; i += 2) {
          const wx = origin.x + points[i], wy = origin.y + points[i + 1]
          const level = hear(wx, wy)
          if (!level) continue
          audible++
          if (level > nearest) {
            nearest = level
            px = wx
            py = wy
          }
        }
      }
      if (!audible) continue
      // A distant collapse should not bury a close strike.
      const score = nearest * (collapse ? 4 : loud ? 2 : 1 + .1 * Math.min(audible - 1, 4))
      if (score < best || (score === best && kind !== lastHit)) continue
      best = score
      kind = event
      count = audible
      x = px
      y = py
    }
    if (!kind) return
    let gain = 1
    if (kind === 'collapse') {
      nextCollapse = nextHeavy = nextHit = time + .46
    } else if (heavy(kind)) {
      nextHeavy = time + .46 + Math.random() * .24
      nextHit = time + .26 + Math.random() * .16
    } else {
      // Leave space between clusters and soften sustained combat.
      const busy = time - lastTime < .65
      nextHit = time + (busy ? .31 : .21) + Math.random() * .16
      gain = (busy ? .7 : 1) * (1 + Math.min(count - 1, 4) * .06)
      lastHit = kind
    }
    lastTime = time
    let draw = bags.get(kind)
    if (!draw) {
      draw = shuffleBag()
      bags.set(kind, draw)
    }
    return {
      kind, x, y, variant: draw(), rate: .94 + Math.random() * .12,
      gain: volume[kind] * gain * (.82 + Math.random() * .18),
    }
  }
}

export function createBattleSounds(camera: () => Camera) {
  const active = new Map<AudioBufferSourceNode, Point & { level: GainNode, gain: number }>()
  const buffers = new Map<string, AudioBuffer>()
  let mix = createMix()

  function stop() {
    for (const source of active.keys()) source.stop()
    active.clear()
    mix = createMix()
  }

  function sound(kind: Impact, variant: number): AudioBuffer {
    const key = kind + variant
    let buffer = buffers.get(key)
    if (!buffer) {
      const samples = renderImpact(kind, variant)
      buffer = new AudioBuffer({ length: samples.length, numberOfChannels: 1, sampleRate })
      buffer.copyToChannel(samples, 0)
      buffers.set(key, buffer)
    }
    return buffer
  }

  // Renders one sound per calm frame.
  async function prepare(calm: Calm): Promise<void> {
    for (const kind of kinds) {
      for (let variant = 0; variant < variants; variant++) {
        if (buffers.has(kind + variant)) continue
        await calm()
        sound(kind, variant)
      }
    }
  }

  function move() {
    if (!active.size) return
    const hear = listener(camera())
    for (const { x, y, gain, level } of active.values()) {
      level.gain.setTargetAtTime(gain * hear(x, y), level.context.currentTime, .01)
    }
  }

  function damage(context: AudioContext, battles: readonly BattleSounds[]) {
    const hear = listener(camera())
    const cue = mix(battles, hear, context.currentTime)
    if (!cue) return
    const { kind, x, y, variant, rate } = cue
    const gain = cue.gain * preferences.volume / 100
    const source = context.createBufferSource()
    source.buffer = sound(kind, variant)
    source.playbackRate.value = rate
    const level = context.createGain()
    level.gain.value = gain * hear(x, y)
    source.connect(level).connect(context.destination)
    source.onended = () => active.delete(source)
    active.set(source, { x, y, level, gain })
    source.start()
  }

  return { damage, move, stop, prepare }
}
