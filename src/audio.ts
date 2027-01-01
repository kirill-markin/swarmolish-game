import type { playDisasterAudio } from './disaster-audio.ts'
import { renderImpact, sampleRate, variants, type ActionSound } from './impacts.ts'
import { spellVariants, spellVoice, type SpellVoice } from './spell-voices.ts'
import type { Calm } from './warm-up.ts'
import type { Impact, Impacts, Point, View } from './world.ts'
import { projection } from './world-core.ts'

export type { ActionSound }
export type DisasterSound = (context: AudioContext, output: AudioNode) => ReturnType<typeof playDisasterAudio>

const volume: Record<Impact, number> = {
  bladeStone: .14, bladeArmor: .105, bladeWood: .125,
  arrowStone: .095, arrowArmor: .08, arrowWood: .09,
  clawStone: .12, clawArmor: .105, clawWood: .11,
  slam: .19, blast: .22, breach: .2, collapse: .26,
}
const actionVolume = { summon: .055, recall: .036, capture: .18, order: .095 }
const interval = { summon: .26, recall: .39, capture: .35, order: .11 }
const spellVolume: Record<SpellVoice, number> = {
  flight: .105, fireball: .32, shockWave: .21, arrowStorm: .12, giantsFist: .29,
  iceWall: .14, protectiveDome: .13, shatter: .14, tornado: .11, earthquake: .17,
  healing: .11, portal: .15, resurrection: .15, timeStop: .14,
}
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
  return (wx: number, wy: number, radius?: number) => {
    // A player's spell stays audible across its footprint, even at map zoom.
    if (radius !== undefined) {
      const dx = (wx - x) / (view.w + radius * 2)
      const dy = (wy * projection - y) / (view.h + radius * 2 * projection)
      return (.55 + .45 * Math.sqrt(zoomGain)) * Math.max(0, 1 - dx * dx - dy * dy)
    }
    const dx = (wx - x) * scaleX, dy = (wy * projection - y) * scaleY
    const fade = Math.max(0, 1 - dx * dx - dy * dy)
    return zoomGain * fade * fade
  }
}

function shuffleBag(size: number) {
  const bag = Array.from({ length: size }, (_, i) => i)
  let remaining = size
  return () => {
    // At refill the last draw is at index zero. Exclude it from the first draw.
    const first = remaining === 0 ? 1 : 0
    if (!remaining) remaining = size
    const index = first + Math.floor(Math.random() * (remaining - first))
    const variant = bag[index]
    bag[index] = bag[--remaining]
    bag[remaining] = variant
    return variant
  }
}

export function variations<Kind extends string>(size: number) {
  const bags = new Map<Kind, () => number>()
  return (kind: Kind) => {
    let draw = bags.get(kind)
    if (!draw) {
      draw = shuffleBag(size)
      bags.set(kind, draw)
    }
    return draw()
  }
}

function jitter(spread: number) {
  return 1 + spread * (Math.random() * 2 - 1)
}

export function createMix() {
  let nextHit = 0, nextHeavy = 0, nextBlast = 0, nextCollapse = 0
  let lastHit: Impact | undefined
  let lastTime = -Infinity

  return (battles: readonly BattleSounds[], hear: ReturnType<typeof listener>, time: number) => {
    let kind: Impact | undefined
    let x = 0, y = 0, count = 0, best = 0
    for (const event of kinds) {
      const loud = heavy(event)
      const collapse = event === 'collapse'
      if (time < (collapse ? nextCollapse : event === 'blast' ? nextBlast : loud ? nextHeavy : nextHit)) continue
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
      if (kind === 'blast') nextBlast = time + .33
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
      kind, x, y,
      gain: volume[kind] * gain * (.82 + Math.random() * .18),
    }
  }
}

type Spatial = { point: Point, radius?: number, gain: number, level: GainNode, pan: StereoPannerNode, filter: BiquadFilterNode }

function position(voice: Spatial, camera: Camera, hear: ReturnType<typeof listener>, smoothing: number) {
  const { point, level, gain, pan, filter } = voice
  const time = level.context.currentTime
  const amplitude = hear(point.x, point.y, voice.radius)
  const balance = (point.x - centerX(camera)) / camera.view.w
  level.gain.setTargetAtTime(gain * amplitude, time, smoothing)
  pan.pan.setTargetAtTime(Math.max(-.8, Math.min(.8, balance * 1.4)), time, smoothing)
  filter.frequency.setTargetAtTime(650 + 9200 * Math.sqrt(amplitude), time, smoothing)
}

export function createBattleSounds(camera: () => Camera) {
  const active = new Map<AudioBufferSourceNode, Spatial | undefined>()
  const spells = new Map<AudioBufferSourceNode, Spatial>()
  let disaster: { voice: Spatial, stop: () => void } | undefined
  const buffers = new Map<string, AudioBuffer>()
  const spellBuffers = new Map<string, AudioBuffer>()
  const next = new Map<ActionSound, number>()
  const impactVariant = variations<Impact | ActionSound>(variants)
  const spellVariant = variations<SpellVoice>(spellVariants)
  let generation = 0
  let mix = createMix()

  function pauseBattle() {
    generation++
    for (const source of [...active.keys(), ...spells.keys()]) {
      source.onended = null
      source.stop()
      source.disconnect()
    }
    active.clear()
    spells.clear()
    next.clear()
    mix = createMix()
  }

  function pause() {
    pauseBattle()
    disaster?.stop()
    disaster = undefined
  }

  function stop() {
    pause()
    buffers.clear()
    spellBuffers.clear()
  }

  function mono(samples: Float32Array<ArrayBuffer>) {
    const buffer = new AudioBuffer({ length: samples.length, numberOfChannels: 1, sampleRate })
    buffer.copyToChannel(samples, 0)
    return buffer
  }

  function impactBuffer(kind: Impact | ActionSound, variant: number) {
    const key = kind + variant
    let buffer = buffers.get(key)
    if (!buffer) {
      buffer = mono(renderImpact(kind, variant))
      buffers.set(key, buffer)
    }
    return buffer
  }

  function spellBuffer(kind: SpellVoice) {
    const variant = spellVariant(kind)
    const key = kind + variant
    const buffer = spellBuffers.get(key) ?? mono(spellVoice(kind, variant))
    // Keep the twelve most recently played textures (under 1 MiB of mono samples).
    spellBuffers.delete(key)
    spellBuffers.set(key, buffer)
    if (spellBuffers.size > 12) spellBuffers.delete(spellBuffers.keys().next().value!)
    return buffer
  }

  async function prepare(calm: Calm): Promise<void> {
    const pass = ++generation
    for (let variant = 0; variant < variants; variant++) {
      for (const kind of kinds) {
        if (buffers.has(kind + variant)) continue
        await calm()
        if (pass !== generation) return
        impactBuffer(kind, variant)
      }
    }
  }

  function move() {
    if (!active.size && !spells.size && !disaster) return
    const view = camera()
    const hear = listener(view)
    for (const voice of active.values()) if (voice) position(voice, view, hear, .01)
    for (const voice of spells.values()) position(voice, view, hear, .01)
    if (disaster) position(disaster.voice, view, hear, .01)
  }

  function spatial(context: AudioContext, output: AudioNode, point: Point, gain: number, radius?: number) {
    const view = camera()
    const level = context.createGain()
    const pan = context.createStereoPanner()
    const filter = context.createBiquadFilter()
    filter.Q.value = -3
    const voice = { point, radius, level, gain, pan, filter }
    position(voice, view, listener(view), 0)
    level.connect(filter).connect(pan).connect(output)
    return voice
  }

  function spell(context: AudioContext, output: AudioNode, kind: SpellVoice, point: Point, split: boolean) {
    if (!listener(camera())(point.x, point.y, 0)) return
    // Keep room for the main explosion even during overlapping volleys and split shots.
    if (spells.size >= (kind === 'fireball' && !split ? 6 : 4)) return
    const source = context.createBufferSource()
    source.buffer = spellBuffer(kind)
    source.playbackRate.value = (split ? 1.32 : 1) * jitter(kind === 'flight' ? .025 : .05)
    const gain = spellVolume[kind] * (split ? .38 : 1) * jitter(.06)
    const voice = spatial(context, output, point, gain, 0)
    source.connect(voice.level)
    source.onended = () => spells.delete(source)
    spells.set(source, voice)
    source.start()
  }

  function catastrophe(context: AudioContext, output: AudioNode, point: Point, radius: number, start: DisasterSound) {
    disaster?.stop()
    const voice = spatial(context, output, point, 1, radius)
    const { source, stop } = start(context, voice.level)
    source.onended = () => { disaster = undefined }
    disaster = { voice, stop }
  }

  function play(context: AudioContext, output: AudioNode, kind: Impact | ActionSound, gain: number, point?: Point) {
    // Reserve room for a collapse or blast and the capture that may follow it.
    if (active.size >= (kind === 'capture' ? 6 : kind === 'collapse' || kind === 'blast' ? 5 : 4)) return
    const source = context.createBufferSource()
    source.buffer = impactBuffer(kind, impactVariant(kind))
    source.playbackRate.value = jitter(kind === 'summon' || kind === 'recall' ? .02 : .06)
    const voice = point && spatial(context, output, point, gain)
    if (voice) source.connect(voice.level)
    else {
      const level = context.createGain()
      level.gain.value = gain
      source.connect(level).connect(output)
    }
    source.onended = () => active.delete(source)
    active.set(source, voice)
    source.start()
  }

  function damage(context: AudioContext, output: AudioNode, battles: readonly BattleSounds[]) {
    const cue = mix(battles, listener(camera()), context.currentTime)
    if (cue) play(context, output, cue.kind, cue.gain, cue)
  }

  function action(context: AudioContext, output: AudioNode, kind: ActionSound) {
    const time = context.currentTime
    if (time < (next.get(kind) ?? 0)) return
    next.set(kind, time + interval[kind] * (1 + .35 * Math.random()))
    play(context, output, kind, actionVolume[kind] * jitter(.07))
  }

  return { damage, action, spell, catastrophe, move, pauseBattle, pause, stop, prepare }
}
