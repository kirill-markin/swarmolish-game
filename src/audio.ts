import { renderImpact, sampleRate, variants, type Impact } from './impacts.ts'
import type { Calm } from './warm-up.ts'
import type { ImpactCounts } from './world.ts'

const volume = {
  bladeStone: .14, bladeArmor: .105, arrowStone: .095, arrowArmor: .08,
  slam: .19, blast: .22, breach: .2, collapse: .26,
}
const hits = ['bladeStone', 'bladeArmor', 'arrowStone', 'arrowArmor'] as const
const heavy = ['breach', 'blast', 'slam'] as const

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

  return (previous: Readonly<ImpactCounts>, current: Readonly<ImpactCounts>, time: number) => {
    let kind: Impact | undefined
    let gain = 1
    if (current.collapse > previous.collapse && time >= nextCollapse) {
      kind = 'collapse'
      nextCollapse = nextHeavy = nextHit = time + .46
    } else if (time >= nextHeavy) {
      kind = heavy.find(event => current[event] > previous[event])
      if (kind) {
        nextHeavy = time + .46 + Math.random() * .24
        nextHit = time + .26 + Math.random() * .16
      }
    }
    if (!kind) {
      if (time < nextHit) return
      let count = 0
      for (const hit of hits) {
        const delta = current[hit] - previous[hit]
        if (delta > count || (delta > 0 && delta === count && kind === lastHit)) {
          kind = hit
          count = delta
        }
      }
      if (!kind) return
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
      kind, variant: draw(), rate: .94 + Math.random() * .12,
      gain: volume[kind] * gain * (.82 + Math.random() * .18),
    }
  }
}

export function bindBattleAudio() {
  const mute = document.querySelector<HTMLInputElement>('#mute')!
  const active = new Set<AudioBufferSourceNode>()
  let context: AudioContext | undefined
  const buffers = new Map<string, AudioBuffer>()
  let mix = createMix()

  function unavailable(error: Error) {
    console.warn('Battle sounds unavailable', error)
    mute.checked = mute.disabled = true
    mute.title = 'Audio unavailable'
  }

  function unlock() {
    if (mute.checked || mute.disabled) return
    if (!window.AudioContext) return unavailable(new Error('Web Audio is unsupported'))
    if (!context) {
      try {
        context = new AudioContext()
      } catch (error) {
        if (!(error instanceof DOMException)) throw error
        return unavailable(error)
      }
    }
    if (context.state !== 'running') context.resume().catch(unavailable)
  }

  function stop() {
    for (const source of active) source.stop()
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
    for (const kind of Object.keys(volume) as Impact[]) {
      for (let variant = 0; variant < variants; variant++) {
        if (buffers.has(kind + variant)) continue
        await calm()
        sound(kind, variant)
      }
    }
  }

  function damage(previous: Readonly<ImpactCounts>, current: Readonly<ImpactCounts>) {
    if (!context || context.state !== 'running' || mute.checked || document.hidden) return
    const cue = mix(previous, current, context.currentTime)
    if (!cue) return
    const { kind, variant, rate, gain } = cue
    const source = context.createBufferSource()
    source.buffer = sound(kind, variant)
    source.playbackRate.value = rate
    const level = context.createGain()
    level.gain.value = gain
    source.connect(level).connect(context.destination)
    source.onended = () => active.delete(source)
    active.add(source)
    source.start()
  }

  window.addEventListener('pointerdown', unlock)
  window.addEventListener('pointerup', unlock)
  window.addEventListener('keydown', unlock)
  mute.onchange = () => mute.checked ? stop() : unlock()
  return { damage, stop, prepare }
}
