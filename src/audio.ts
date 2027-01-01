import { renderImpact, sampleRate, variants, type ActionSound } from './impacts.ts'
import type { Calm } from './warm-up.ts'
import type { Impact, Impacts, Point, View } from './world.ts'
import { projection } from './world-core.ts'

export type { ActionSound }

const volume: Record<Impact, number> = {
  bladeStone: .14, bladeArmor: .105, bladeWood: .125,
  arrowStone: .095, arrowArmor: .08, arrowWood: .09,
  clawStone: .12, clawArmor: .105, clawWood: .11,
  slam: .19, blast: .22, breach: .2, collapse: .26,
}
const actionVolume = { summon: .055, recall: .036, spell: .17, capture: .18, order: .095 }
const interval = { summon: .26, recall: .39, spell: .25, capture: .35, order: .11 }
const kinds = Object.keys(volume) as Impact[]
const heavy = (kind: Impact) => kind === 'breach' || kind === 'blast' || kind === 'slam'

export type BattleSounds = { origin: Point, impacts: Impacts }
export type Camera = { site: Point, view: View, width: number }

function centerX({ site, view }: Camera) {
  return site.x + view.w / 2 - view.cx
}

export function listener(camera: Camera) {
  const { site, view, width } = camera
  const x = centerX(camera)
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

function variations() {
  const bags = new Map<Impact | ActionSound, () => number>()
  return (kind: Impact | ActionSound) => {
    let draw = bags.get(kind)
    if (!draw) {
      draw = shuffleBag()
      bags.set(kind, draw)
    }
    return draw()
  }
}

export function createMix() {
  const variant = variations()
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
    return {
      kind, x, y, variant: variant(kind), rate: .94 + Math.random() * .12,
      gain: volume[kind] * gain * (.82 + Math.random() * .18),
    }
  }
}

type Spatial = { point: Point, gain: number, level: GainNode, pan: StereoPannerNode, filter: BiquadFilterNode }

function position(voice: Spatial, camera: Camera, hear: ReturnType<typeof listener>, smoothing: number) {
  const { point, level, gain, pan, filter } = voice
  const time = level.context.currentTime
  const amplitude = hear(point.x, point.y)
  const balance = (point.x - centerX(camera)) / camera.view.w
  level.gain.setTargetAtTime(gain * amplitude, time, smoothing)
  pan.pan.setTargetAtTime(Math.max(-.8, Math.min(.8, balance * 1.4)), time, smoothing)
  filter.frequency.setTargetAtTime(650 + 9200 * Math.sqrt(amplitude), time, smoothing)
}

export function createBattleSounds(camera: () => Camera) {
  const active = new Map<AudioBufferSourceNode, Spatial | undefined>()
  const buffers = new Map<string, AudioBuffer>()
  const next = new Map<ActionSound, number>()
  const variant = variations()
  let generation = 0
  let mix = createMix()

  function pause() {
    generation++
    for (const source of active.keys()) {
      source.onended = null
      source.stop()
      source.disconnect()
    }
    active.clear()
    next.clear()
    mix = createMix()
  }

  function stop() {
    pause()
    buffers.clear()
  }

  function sound(kind: Impact | ActionSound, variant: number): AudioBuffer {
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

  async function prepare(calm: Calm): Promise<void> {
    const pass = ++generation
    for (let variant = 0; variant < variants; variant++) {
      for (const kind of kinds) {
        if (buffers.has(kind + variant)) continue
        await calm()
        if (pass !== generation) return
        sound(kind, variant)
      }
    }
  }

  function move() {
    if (!active.size) return
    const view = camera()
    const hear = listener(view)
    for (const voice of active.values()) if (voice) position(voice, view, hear, .01)
  }

  function play(context: AudioContext, output: AudioNode, kind: Impact | ActionSound, variant: number,
    rate: number, gain: number, point?: Point) {
    // Reserve room for a collapse and the capture that may follow it.
    if (active.size >= (kind === 'capture' ? 6 : kind === 'collapse' ? 5 : 4)) return
    const source = context.createBufferSource()
    source.buffer = sound(kind, variant)
    source.playbackRate.value = rate
    const level = context.createGain()
    source.connect(level)
    let voice: Spatial | undefined
    if (point) {
      const view = camera()
      const pan = context.createStereoPanner()
      const filter = context.createBiquadFilter()
      filter.Q.value = -3
      voice = { point, level, gain, pan, filter }
      position(voice, view, listener(view), 0)
      level.connect(filter).connect(pan).connect(output)
    } else {
      level.gain.value = gain
      level.connect(output)
    }
    source.onended = () => active.delete(source)
    active.set(source, voice)
    source.start()
  }

  function damage(context: AudioContext, output: AudioNode, battles: readonly BattleSounds[]) {
    const cue = mix(battles, listener(camera()), context.currentTime)
    if (cue) play(context, output, cue.kind, cue.variant, cue.rate, cue.gain, cue)
  }

  function action(context: AudioContext, output: AudioNode, kind: ActionSound) {
    const time = context.currentTime
    if (time < (next.get(kind) ?? 0)) return
    next.set(kind, time + interval[kind] * (1 + .35 * Math.random()))
    play(context, output, kind, variant(kind), .91 + .18 * Math.random(), actionVolume[kind])
  }

  return { damage, action, move, pause, stop, prepare }
}
