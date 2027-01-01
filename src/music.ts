import type { SoundScene } from './sound-scene.ts'

// Six eighths per bar. Each pair of bars asks and answers a short question
// in scale degrees relative to the current chord.
const calls = [
  [2, null, 4, 5, 4, null], [4, 3, 2, null, 0, null], [0, null, 2, 4, null, 3],
  [null, 2, 3, 4, null, 6], [4, null, null, 2, 1, 2], [2, 4, null, 7, null, 6],
]
const replies = [
  [4, null, 2, 0, null, null], [2, 1, 0, null, null, 1],
  [4, 5, 4, 2, null, null], [0, null, null, null, 1, 2],
]
const changes = [
  [0, -2, -3, -1, 0, 2, -3, 0], [0, 2, 1, -3, 0, -2, -1, 0],
  [0, -3, 2, -2, 1, -3, -1, 0], [0, -1, -2, 0, 2, 1, -3, 0],
]
const dorian = [0, 2, 3, 5, 7, 9, 10], minor = [0, 2, 3, 5, 7, 8, 10], major = [0, 2, 4, 5, 7, 9, 11]
const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]
const vary = <T>(items: readonly T[], last: T): T => pick(items.filter(item => item !== last))

export function createMusic(context: AudioContext, output: AudioNode) {
  function instrument(harmonics: number[], attack: number, sustain: number) {
    const wave = context.createPeriodicWave(new Float32Array(harmonics.length + 1), [0, ...harmonics])
    return { wave, attack, sustain }
  }
  const lute = instrument([1, .52, .23, .08, .11, .04], .006, .018)
  const flute = instrument([1, .12, .07, .015], .066, .51)
  const bass = instrument([1, .33, .09, .12], .028, .14)
  const bell = instrument([1, .36, 0, .08, .21, 0, .06], .009, .04)
  const drum = instrument([1, .21, .08], .004, .012)
  const active = new Map<OscillatorNode, { start: number, end: number }>()
  const fader = context.createGain()
  fader.connect(output)

  function note(voice: typeof lute, at: number, hz: number, length: number, volume: number) {
    const source = context.createOscillator(), envelope = context.createGain()
    source.setPeriodicWave(voice.wave)
    if (voice === drum) {
      source.frequency.setValueAtTime(hz * 2.8, at)
      source.frequency.exponentialRampToValueAtTime(hz, at + .055)
    } else {
      source.frequency.setValueAtTime(voice === flute ? hz * .982 : hz, at)
      if (voice === flute) {
        source.frequency.linearRampToValueAtTime(hz, at + voice.attack)
        for (let t = .25; t < length; t += .2) {
          source.frequency.linearRampToValueAtTime(hz * 1.004, at + t - .1)
          source.frequency.linearRampToValueAtTime(hz * .996, at + t)
        }
      }
    }
    const peak = volume * (.86 + Math.random() * .14)
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(peak, at + voice.attack)
    envelope.gain.exponentialRampToValueAtTime(peak * voice.sustain, at + length * .82)
    envelope.gain.linearRampToValueAtTime(0, at + length)
    source.connect(envelope).connect(fader)
    active.set(source, { start: at, end: at + length })
    source.onended = () => active.delete(source)
    source.start(at)
    source.stop(at + length)
  }

  let scene: SoundScene
  let tonic = 146.83, scale = dorian, progression = pick(changes)
  let call = pick(calls), reply = pick(replies), lead = flute
  let bar = 0, step = 0, pulse = .25, next = context.currentTime + .06
  let timer: number | undefined
  let celebrationEnds = 0
  let fadeEnd = 0, tempo = 1

  function pitch(degree: number) {
    const semitones = scale[(degree + 7) % 7] + 12 * Math.floor(degree / 7)
    return tonic * 2 ** (semitones / 12)
  }

  function startBar() {
    const fresh = next < fadeEnd
    if (!bar && (fresh || scene.battle < .5)) tonic = vary([130.81, 146.83, 164.81, 174.61], tonic)
    if (bar % 8 === 0) progression = vary(changes, progression)
    if (bar % 4 === 0) {
      scale = scene.inferno > .35 ? minor : scene.town > .35 ? major : dorian
      call = vary(calls, call)
      lead = fresh ? vary([lute, flute, bell], lead)
        : scene.overview || scene.mountain + scene.sea + scene.water > .55 ? bell
        : scene.forest > .35 ? flute : pick([lute, flute])
    }
    if (bar % 2 === 0) reply = vary(replies, reply)
    const target = (scene.overview ? .36 : .265 - scene.battle * .075 - scene.town * .025) * tempo
    pulse = fresh ? target : pulse + (target - pulse) * .35
  }

  function playStep() {
    if (!step) startBar()
    const root = progression[bar % 8]
    const cadence = bar % 8 === 7
    if (!step) note(bass, next, pitch(root) / 2, pulse * 5.9, .092)
    if (!scene.overview && !cadence && (step === 1 || step === 3 || (step === 5 && Math.random() < .5))) {
      note(lute, next + .012, pitch(root + (step === 3 ? 2 : 4)), pulse * 1.8, .048)
    }
    const accent = step === 3 || (step === 5 && scene.battle > .65 && bar % 2 === 1)
    if (!scene.overview && scene.battle > .1 && (!step || (!cadence && accent))) {
      note(drum, next, step ? 105 : 73, .155, (step ? .08 : .13) * scene.battle)
    }
    const motif = bar % 2 ? reply : call
    const degree = cadence ? (step ? null : 0) : motif[step]
    if (degree !== null && (!scene.overview || step % 3 === 0) && next >= celebrationEnds) {
      let end = cadence ? 4 : step + 1
      while (!cadence && end < 6 && motif[end] === null) end++
      note(lead, next, pitch(root + degree) * 2, pulse * (end - step - .08), lead === lute ? .079 : .047)
    }
    next += pulse
    if (++step === 6) {
      step = 0
      if (++bar === 16) {
        bar = 0
        next += scene.battle < .5 ? 2 + Math.random() * 5 : pulse * 2
      }
    }
  }

  // The timer only fills the lookahead window. Let the audio clock time
  // each onset, skipping missed time after a stall rather than bursting.
  function schedule() {
    const now = context.currentTime
    next = Math.max(next, now + .01)
    while (next < now + .2) playStep()
    timer = window.setTimeout(schedule, (next - now - .15) * 1000)
  }

  function celebrate() {
    const start = context.currentTime + .015
    if (start < celebrationEnds) return
    for (const [i, degree] of [0, 2, 4, 7].entries()) {
      note(bell, start + i * .11, pitch(degree) * 2, i === 3 ? .78 : .105, .094)
    }
    celebrationEnds = start + 1.11
  }

  function update(view: SoundScene) {
    scene = view
    if (timer === undefined) schedule()
  }

  function regenerate(): boolean {
    const now = context.currentTime
    if (timer === undefined || now < fadeEnd) return false
    window.clearTimeout(timer)
    next = now + .1
    fadeEnd = next + .06
    fader.gain.setValueAtTime(1, now)
    fader.gain.linearRampToValueAtTime(0, next)
    fader.gain.linearRampToValueAtTime(1, fadeEnd)
    // Cancel queued notes immediately. Let shorter notes finish inside the fade.
    for (const [source, { start, end }] of active) {
      if (start > now) source.stop(now)
      else if (end > next) source.stop(next)
    }
    celebrationEnds = next
    bar = step = 0
    tempo = vary([.9, 1, 1.14], tempo)
    schedule()
    return true
  }

  function stop() {
    window.clearTimeout(timer)
    timer = undefined
    fader.disconnect()
    for (const source of active.keys()) {
      source.onended = null
      source.stop()
    }
    active.clear()
  }

  return { update, celebrate, regenerate, stop }
}
