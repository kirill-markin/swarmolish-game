import { createComposer } from './music-score.ts'
import { musicSpace } from './music-space.ts'
import { random } from './random.ts'

export function createMusic(context: AudioContext, output: AudioNode) {
  function instrument(harmonics: number[], attack: number, sustain: number) {
    const wave = context.createPeriodicWave(new Float32Array(harmonics.length + 1), [0, ...harmonics])
    return { wave, attack, sustain }
  }
  const lute = instrument([1, .41, .18, .07, .09, .04], .009, .018)
  const flute = instrument([1, .15, .09, .015, 0, .04], .066, .51)
  const bass = instrument([1, .45, .26, .12, .09], .14, .49)
  // Sound the fourth harmonic as the fundamental so metal and skin can ring off the harmonic series.
  const bell = instrument([0, .24, 0, 1, 0, .17, 0, .3, 0, 0, .28, 0, .09, 0, 0, 0, .15], .012, .075)
  const drum = instrument([0, 0, 0, 1, 0, .49, .24, 0, .31, .12, .23, .15, .12, 0, .1, .09], .004, .018)
  const strings = instrument([1, .8, .45, .32, .35, .29, .16, .21, .09, .1], .1, .67)
  const veil = instrument([1, .04, .38, 0, .07, .02, .12], .138, .66)
  const drone = instrument([1, .45, .19, .09, .17], .72, .76)
  const leads = { flute, bell, strings, veil }
  const active = new Map<OscillatorNode, { start: number, end: number }>()
  const fader = context.createGain()
  fader.connect(output)
  const space = musicSpace(context, fader)
  const expression = random(Math.random() * 2 ** 32)

  function note(voice: typeof lute, at: number, pitch: number, length: number, volume: number) {
    const source = context.createOscillator(), envelope = context.createGain()
    source.setPeriodicWave(voice.wave)
    const hz = voice === bell || voice === drum ? pitch / 4 : pitch
    if (voice === drum) {
      source.frequency.setValueAtTime(hz * 1.65, at)
      source.frequency.exponentialRampToValueAtTime(hz, at + .026)
    } else {
      source.frequency.setValueAtTime(voice === flute ? hz * .982 : hz, at)
      if (voice === flute) {
        source.frequency.linearRampToValueAtTime(hz, at + voice.attack)
        for (let t = .25; t < length; t += .2) {
          source.frequency.linearRampToValueAtTime(hz * 1.004, at + t - .1)
          source.frequency.linearRampToValueAtTime(hz * .996, at + t)
        }
      }
      source.detune.value = expression(601) / 100 - 3
    }
    const peak = volume * (.86 + expression(15) / 100)
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(peak, at + voice.attack)
    envelope.gain.exponentialRampToValueAtTime(peak * voice.sustain, at + length * .82)
    envelope.gain.linearRampToValueAtTime(0, at + length)
    source.connect(envelope).connect(space.input)
    active.set(source, { start: at, end: at + length })
    source.onended = () => active.delete(source)
    source.start(at)
    source.stop(at + length)
  }

  const compose = createComposer(expression(2 ** 32))
  let piece = compose(), bar = piece.nextBar()
  let step = 0, next = context.currentTime + .06
  let timer: number
  let celebrationEnds = 0, transitionEnds = 0

  function playStep() {
    if (step === bar.melody.length) {
      // Wait until the next downbeat enters the scheduler, so a manual skip during the rest takes only one style.
      if (bar.final) {
        piece = compose()
        transitionEnds = next
      }
      bar = piece.nextBar()
      step = 0
    }
    const { pulse, pitch, style } = piece
    const { root, melody } = bar
    if (!step) {
      space.shape(next, bar.cutoff, style.wet)
      note(bass, next, pitch(root) / 2, pulse * 6.6, .059)
      if (bar.drone) note(drone, next, pitch(0) * .501, pulse * 24, .04)
    }
    if (bar.plucks.includes(step)) {
      note(lute, next + .012, pitch(root + (step === 3 ? 2 : 4)), pulse * 1.8, .048)
    }
    if (bar.drums.includes(step)) {
      note(drum, next, step ? 87 : 58, step ? .29 : .51, step ? .093 : .16)
    }
    const degree = melody[step]
    if (degree !== null && next >= celebrationEnds) {
      let end = step + 1
      while (end < melody.length && melody[end] === null) end++
      const lead = leads[bar.lead]
      const hz = pitch(root + degree) * (lead === strings ? 1 : 2)
      const length = pulse * (end - step - .08)
      note(lead, next, hz, length, lead === bell ? .073 : .047)
      if (lead === strings) note(strings, next + .035, hz * 1.005, length, .032)
      if (lead === veil) note(veil, next + .025, hz * .993, length, .023)
    }
    next += pulse
    if (++step === melody.length) next += bar.rest * pulse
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
      note(bell, start + i * .11, piece.pitch(degree) * 2, i === 3 ? .78 : .105, .094)
    }
    celebrationEnds = start + 1.11
  }

  function regenerate(): boolean {
    const now = context.currentTime
    if (now < transitionEnds) return false
    window.clearTimeout(timer)
    next = now + .1
    transitionEnds = next + .06
    fader.gain.setValueAtTime(1, now)
    fader.gain.linearRampToValueAtTime(0, next)
    fader.gain.linearRampToValueAtTime(1, transitionEnds)
    // Cancel queued notes immediately. Let shorter notes finish inside the fade.
    for (const [source, { start, end }] of active) {
      if (start > now) source.stop(now)
      else if (end > next) source.stop(next)
    }
    celebrationEnds = next
    step = 0
    piece = compose()
    bar = piece.nextBar()
    schedule()
    return true
  }

  function stop() {
    window.clearTimeout(timer)
    fader.disconnect()
    space.stop()
    for (const source of active.keys()) {
      source.onended = null
      source.stop()
    }
    active.clear()
  }

  schedule()
  return { celebrate, regenerate, stop }
}
