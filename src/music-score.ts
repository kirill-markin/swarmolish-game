import { random } from './random.ts'

const phraseBars = 16, stepsPerBar = 6
const minRest = 2, maxRest = 5

// Scale degrees relative to the chord. A phrase keeps its contour when its rhythm changes.
const calls = [[2, 4, 5, 4], [4, 3, 2, 0], [0, 2, 4, 3], [2, 3, 4, 6], [4, 2, 1, 2],
  [2, 4, 7, 6], [0, -1, 0, 2], [4, 5, 2, 3], [2, 1, -1, 0], [0, 4, 3, 1]]
const replies = [[4, 2, 0], [2, 1, 0], [4, 5, 2], [0, 1, 2], [2, -1, 0], [4, 3, 4], [0, -2, -1]]
const changes = [
  [0, -2, -3, -1, 0, 2, -3, 0], [0, 2, 1, -3, 0, -2, -1, 0],
  [0, -3, 2, -2, 1, -3, -1, 0], [0, -1, -2, 0, 2, 1, -3, 0],
  [0, 0, -2, -2, 2, -1, 0, 0], [0, 1, 0, -3, -2, -2, -1, 0],
  [0, -2, 0, 3, 3, 2, -1, 0], [0, -1, 0, -1, -2, -3, -3, 0],
]
const minor = [0, 2, 3, 5, 7, 8, 10], phrygian = [0, 1, 3, 5, 7, 8, 10]
const voices = {
  bell: ['bell', 'metal', 'choir'], flute: ['flute', 'bassFlute', 'cello'],
  strings: ['strings', 'cello', 'choir'], veil: ['veil', 'choir', 'bassFlute'],
} as const
type Style = {
  lead: keyof typeof voices
  scale: number[], pulse: number, cutoff: number, wet: number, beats: number[][]
}
const styles: Style[] = [
  { lead: 'bell', scale: phrygian, pulse: .34, cutoff: 1750, wet: .24, beats: [[0, 4], [2], [0, 3]] },
  { lead: 'flute', scale: minor, pulse: .285, cutoff: 2350, wet: .14, beats: [[0, 2, 3, 5], [1, 3, 4], [0, 2, 4]] },
  { lead: 'strings', scale: minor, pulse: .255, cutoff: 1550, wet: .1, beats: [[0, 3, 5], [0, 3], [0, 2, 3]] },
  { lead: 'veil', scale: phrygian, pulse: .31, cutoff: 2700, wet: .21, beats: [[1, 4], [0, 3, 4], [0, 2, 5]] },
]

// Keep the score's random stream independent of sound effects and scenery.
export function createComposer(seed: number) {
  const rand = random(seed)
  const pick = <T>(items: readonly T[]): T => items[rand(items.length)]
  const vary = <T>(items: readonly T[], last: T) => pick(items.filter(item => item !== last))
  let previous: Style | undefined
  const remaining: Style[] = []

  return function compose() {
    if (!remaining.length) remaining.push(...styles)
    const style = previous ? vary(remaining, previous) : pick(remaining)
    remaining.splice(remaining.indexOf(style), 1)
    previous = style
    const tonic = pick([110, 123.47, 130.81, 146.83, 164.81])
    const pulse = style.pulse * (.94 + rand(13) / 100)
    // Choose whole phrases that fit even with the shortest or longest possible rests.
    const steps = phraseBars * stepsPerBar
    const least = Math.ceil(180 / ((steps + minRest) * pulse))
    const most = Math.floor(300 / ((steps + maxRest) * pulse))
    const finalBar = phraseBars * (least + rand(most - least + 1))
    let progression = pick(changes), call = pick(calls), reply = pick(replies)
    const palette = voices[style.lead]
    let lead: typeof palette[number] = style.lead
    let bar = 0, quiet = false, holdingBass = false

    function pitch(degree: number) {
      const semitones = style.scale[(degree + 7) % 7] + 12 * Math.floor(degree / 7)
      return tonic * 2 ** (semitones / 12)
    }

    function nextBar() {
      if (bar && bar % phraseBars === 0) lead = vary<typeof lead>(palette, lead)
      if (bar && bar % 8 === 0) {
        progression = vary(changes, progression)
        quiet = !quiet && rand(3) === 0
      }
      if (bar && bar % 4 === 0) call = vary(calls, call)
      if (bar && bar % 2 === 0) reply = vary(replies, reply)
      const root = progression[bar % 8]
      const cadence = bar % 8 === 7
      // Each progression resolves to the tonic and the next begins there too.
      const tie = root === progression[(bar + 1) % 8] && (bar + 1) % phraseBars !== 0
      const bassBars = holdingBass ? 0 : tie ? 2 : 1
      holdingBass = bassBars === 2
      const motif = bar % 2 ? reply : call
      const sparse = quiet || lead === 'choir'
      const beats = sparse || lead === 'metal' ? pick([[0], [1], [0, 3]]) : pick(style.beats)
      const melody = Array<number | null>(stepsPerBar).fill(null)
      if (cadence) melody[0] = pick([0, 0, 4])
      else if (bar % 4 !== 3 || rand(3)) {
        // The second call can turn downwards instead of retracing the first.
        const invert = bar % 4 === 2 && rand(2)
        for (let i = 0; i < Math.min(beats.length, motif.length); i++) {
          melody[beats[i]] = invert ? 4 - motif[i] : motif[i]
        }
      }
      const drone = bar % 4 === 0 && (style.lead !== 'strings' || !rand(2))
      const cutoff = style.cutoff * (.95 + .3 * Math.sin(bar * Math.PI / 8) + rand(16) / 100)
      const pluck = lead === style.lead ? 'lute' : 'harp'
      const drum = lead === 'strings' ? 'drum' : 'frame'
      const drums = style.lead === 'strings' && !cadence && !sparse ? pick([[], [0], [3], [0, 3]]) : []
      const plucks = cadence || sparse || drums.length ? [] : style.lead === 'flute'
        ? pick([[1], [1, 3], [2, 5]]) : pick([[], [3], [5]])
      bar++
      const rest = bar % phraseBars === 0 ? minRest + rand(maxRest - minRest + 1) : 0
      return { root, bassBars, lead, melody, drone, cutoff, pluck, plucks, drum, drums, rest, final: bar === finalBar } as const
    }

    return { style, pulse, pitch, nextBar }
  }
}
