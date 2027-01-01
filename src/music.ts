import { createComposer } from './music-score.ts'
import { musicSpace } from './music-space.ts'
import { random } from './random.ts'

export function createMusic(context: AudioContext, output: AudioNode) {
  function instrument(harmonics: number[], attack: number, sustain: number) {
    let wave: PeriodicWave | undefined
    return {
      attack, sustain,
      get wave() {
        return wave ??= context.createPeriodicWave(new Float32Array(harmonics.length + 1), [0, ...harmonics])
      },
    }
  }
  const lute = instrument([1, .41, .18, .07, .09, .04], .042, .06)
  const harp = instrument([1, .18, .05, .09, .015], .06, .12)
  const bass = instrument([1, .38, .2, .08, .05], .21, .68)
  const drone = instrument([1, .45, .19, .09, .17], .72, .76)
  const flute = instrument([1, .15, .09, .015, 0, .04], .12, .55)
  const bassFlute = instrument([1, .09, .17, .03, .04, 0, .025], .21, .62)
  const strings = instrument([1, .8, .45, .32, .35, .29, .16, .21, .09, .1], .17, .67)
  const cello = instrument([1, .64, .29, .42, .19, .12, .08, .07], .22, .72)
  const veil = instrument([1, .04, .38, 0, .07, .02, .12], .18, .66)
  const choir = instrument([1, .28, .54, .33, .05, 0, .02, .08, .05], .32, .8)
  // Sound the fourth harmonic as the fundamental so metal and skin can ring off the harmonic series.
  const bell = instrument([0, .24, 0, 1, 0, .17, 0, .3, 0, 0, .22, 0, .09, 0, 0, 0, .1], .068, .14)
  const metal = instrument([0, 0, 0, 1, 0, 0, .16, .28, 0, 0, 0, .1, .14, 0, 0, 0, .07], .29, .65)
  const drum = instrument([0, 0, 0, 1, 0, .49, .24, 0, .31, .12, .23, .15, .12, 0, .1, .09], .028, .035)
  const frame = instrument([0, 0, 0, 1, 0, .31, 0, .21, .1, 0, .07], .042, .06)
  const leads = { flute, bell, strings, veil, cello, bassFlute, choir, metal }
  const plucks = { lute, harp }, drums = { drum, frame }
  const active = new Map<OscillatorNode, { start: number, end: number }>()
  const fader = context.createGain()
  fader.connect(output)
  const space = musicSpace(context, fader)
  const expression = random(Math.random() * 2 ** 32)

  function note(voice: typeof lute, at: number, pitch: number, length: number, volume: number) {
    const source = context.createOscillator(), envelope = context.createGain()
    source.setPeriodicWave(voice.wave)
    const skin = voice === drum || voice === frame
    const hz = voice === bell || voice === metal || skin ? pitch / 4 : pitch
    const attack = Math.min(voice.attack, length * .5)
    if (skin) {
      source.frequency.setValueAtTime(hz * 1.22, at)
      source.frequency.exponentialRampToValueAtTime(hz, at + .05)
    } else {
      const wind = voice === flute || voice === bassFlute
      source.frequency.setValueAtTime(wind ? hz * .99 : hz, at)
      if (wind) {
        source.frequency.linearRampToValueAtTime(hz, at + attack)
        for (let t = attack + .2; t < length; t += .2) {
          source.frequency.linearRampToValueAtTime(hz * 1.002, at + t - .1)
          source.frequency.linearRampToValueAtTime(hz * .998, at + t)
        }
      }
      source.detune.value = expression(601) / 100 - 3
    }
    const peak = volume * (.86 + expression(15) / 100)
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(peak, at + attack)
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
      if (bar.bassBars) note(bass, next, pitch(root) / 2, pulse * (6 * bar.bassBars + 1.2), .046)
      if (bar.drone) note(drone, next, pitch(0) * .501, pulse * 24, .032)
    }
    if (bar.plucks.includes(step)) {
      note(plucks[bar.pluck], next + .035, pitch(root + (step === 3 ? 2 : 4)), pulse * 1.9, .034)
    }
    if (bar.drums.includes(step)) {
      note(drums[bar.drum], next, step ? 87 : 58, step ? .29 : .51, step ? .055 : .09)
    }
    const degree = melody[step]
    if (degree !== null && next >= celebrationEnds) {
      let end = step + 1
      while (end < melody.length && melody[end] === null) end++
      const lead = leads[bar.lead]
      const high = lead === flute || lead === bell || lead === veil
      const hz = pitch(root + degree) * (high ? 2 : 1)
      const length = pulse * (end - step - .08)
      note(lead, next, hz, length, lead === bell ? .043 : .036)
      if (lead === strings) note(strings, next + .035, hz * 1.005, length, .021)
      if (lead === veil || lead === choir) note(lead, next + .025, hz * .995, length, .015)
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
      note(bell, start + i * .11, piece.pitch(degree) * 2, i === 3 ? .78 : .105, .057)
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
