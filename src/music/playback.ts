import { blockSeconds, overlap, sampleRate, type Piece } from '../music-score.ts'
import type { renderBlock } from './landscape.ts'

const fade = 2.5
const scale = [0, 2, 4, 7, 9, 12, 14]

export function createPlayback(context: BaseAudioContext, output: AudioNode, piece: Piece) {
  const bus = context.createGain()
  bus.gain.value = 0
  bus.connect(output)
  const active = new Set<AudioScheduledSourceNode>()
  let celebrationEnds = 0

  function play(source: AudioScheduledSourceNode, at: number, end: number) {
    active.add(source)
    source.onended = () => active.delete(source)
    source.start(at)
    source.stop(end)
  }

  function wood(at: number, degree: number, level: number) {
    const hz = piece.tonic * 2 ** (scale[degree] / 12)
    for (const [ratio, volume, decay] of [[1, .068, .37], [3.98, .018, .14], [9.1, .008, .083]]) {
      const tone = context.createOscillator(), envelope = context.createGain()
      tone.frequency.value = hz * ratio
      const peak = level * volume * Math.exp(-.136 / decay)
      envelope.gain.setValueAtTime(0, at)
      envelope.gain.linearRampToValueAtTime(peak, at + .136)
      envelope.gain.exponentialRampToValueAtTime(.00001, at + decay * 7)
      tone.connect(envelope).connect(bus)
      play(tone, at, at + decay * 7)
    }
  }

  function celebrate() {
    const at = context.currentTime + .015
    if (at < celebrationEnds) return
    for (const [i, degree] of [0, 2, 4, 5].entries()) wood(at + i * .145, degree, .9)
    celebrationEnds = at + 1.4
  }

  function schedule(data: ReturnType<typeof renderBlock>, index: number, at: number) {
    const end = at + blockSeconds
    const buffer = context.createBuffer(2, data.left.length, sampleRate)
    buffer.copyToChannel(data.left, 0)
    buffer.copyToChannel(data.right, 1)
    const source = context.createBufferSource(), gain = context.createGain()
    source.buffer = buffer
    source.connect(gain).connect(bus)
    // Equal-power overlap hides the seams between independently drawn noise blocks.
    if (!index) bus.gain.setValueAtTime(0, at).linearRampToValueAtTime(1, at + fade)
    else gain.gain.setValueCurveAtTime([0, .383, .707, .924, 1], at, overlap)
    if (index === piece.blocks - 1) bus.gain.setValueAtTime(1, end - fade).linearRampToValueAtTime(0, end)
    else gain.gain.setValueCurveAtTime([1, .924, .707, .383, 0], end - overlap, overlap)
    play(source, at, end)
    if (piece.motif.length && at >= celebrationEnds && (!index || Math.random() < .67)) {
      const root = Math.floor(Math.random() * 3)
      const phrase = index && Math.random() < .5 ? piece.motif.toReversed() : piece.motif
      let time = at + 1.7 + Math.random() * 1.5
      for (const [i, degree] of phrase.entries()) {
        wood(time, degree + root, i ? .66 : .88)
        time += piece.tempo * (.8 + Math.random() * .45)
      }
    }
    return end
  }

  function stop(seconds: number) {
    const now = context.currentTime
    const level = bus.gain.value
    bus.gain.cancelScheduledValues(now)
    bus.gain.setValueAtTime(level, now).linearRampToValueAtTime(0, now + seconds)
    for (const source of active) source.stop(now + seconds)
  }

  return { schedule, celebrate, stop }
}
