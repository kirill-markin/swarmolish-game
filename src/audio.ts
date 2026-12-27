import { random } from './random.ts'

function strike(context: AudioContext, duration: number, pitch: number) {
  const rate = 24000
  const buffer = context.createBuffer(1, Math.ceil(rate * duration), rate)
  const samples = buffer.getChannelData(0)
  const rand = random(712)
  function layer(start: number, frequency: number, decay: number, gain: number) {
    let grit = 0
    const offset = Math.round(start * rate)
    const end = Math.min(samples.length, offset + Math.ceil(7 * rate / decay))
    for (let i = offset; i < end; i++) {
      const t = (i - offset) / rate
      const attack = Math.min(1, t * 800)
      const phase = 2 * Math.PI * frequency * (t + .009 * (1 - Math.exp(-90 * t)))
      grit += .24 * (rand(2000) / 1000 - 1 - grit)
      samples[i] += gain * attack * Math.exp(-decay * t) * (Math.sin(phase) + 2 * grit)
    }
  }
  layer(0, pitch, 7 / duration, .12)
  layer(.012, pitch * 3.7, 62, .05)
  const chips = Math.floor(duration * 17)
  for (let i = 0; i < chips; i++) {
    layer(.04 + i * .045 + rand(20) / 1000, 100 + rand(400), 36 + rand(45), .065 * (1 - i / chips))
  }
  for (let i = 1; i <= 240; i++) samples[samples.length - i] *= i / 240
  return buffer
}

export function bindDemolitionAudio() {
  const mute = document.querySelector<HTMLInputElement>('#mute')!
  const active = new Set<AudioBufferSourceNode>()
  let context: AudioContext | undefined
  let impact: AudioBuffer, collapse: AudioBuffer
  let nextImpact = 0, nextCollapse = 0

  function unavailable(error: Error) {
    console.warn('Demolition sounds unavailable', error)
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
      impact = strike(context, .15, 162)
      collapse = strike(context, .68, 65)
    }
    if (context.state !== 'running') context.resume().catch(unavailable)
  }

  function stop() {
    for (const source of active) source.stop()
    active.clear()
    nextImpact = nextCollapse = 0
  }

  function damage(previous: readonly number[], current: readonly number[]) {
    if (!context || context.state !== 'running' || mute.checked || document.hidden) return
    const time = context.currentTime
    const destroyed = current.some((hp, i) => !hp && previous[i])
    if (destroyed) {
      if (time < nextCollapse) return
      nextCollapse = time + .38
    } else if (time < nextImpact || !current.some((hp, i) => hp < previous[i])) return
    nextImpact = time + (destroyed ? .44 : .22)
    const source = context.createBufferSource()
    source.buffer = destroyed ? collapse : impact
    source.playbackRate.value = .92 + Math.random() * .16
    source.connect(context.destination)
    source.onended = () => active.delete(source)
    active.add(source)
    source.start()
  }

  window.addEventListener('pointerdown', unlock)
  window.addEventListener('pointerup', unlock)
  window.addEventListener('keydown', unlock)
  mute.onchange = () => mute.checked ? stop() : unlock()
  return { damage, stop }
}
