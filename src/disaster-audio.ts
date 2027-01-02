import type { LegendarySpell } from './content/spells.ts'
import { meteorImpact } from './rendering/disaster-timing.ts'

// Each point follows the normalized time of the corresponding disaster animation.
type Point = [time: number, gain: number, hz: number]

export function playDisasterAudio(context: AudioContext, output: AudioNode, kind: LegendarySpell,
  duration: number, count: number) {
  const noise = context.createBuffer(1, 16384, 16000)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const air = context.createBufferSource()
  air.buffer = noise
  air.loop = true
  const filter = context.createBiquadFilter()
  filter.detune.value = Math.random() * 560 - 280
  air.connect(filter)
  const bass = context.createOscillator()
  bass.type = 'triangle'
  bass.detune.value = Math.random() * 200 - 100
  const start = context.currentTime
  const end = start + duration
  air.playbackRate.setValueAtTime(.8, start)
  air.playbackRate.linearRampToValueAtTime(1.2, end)

  function shape(node: OscillatorNode | BiquadFilterNode, points: Point[]) {
    const level = context.createGain()
    node.connect(level).connect(output)
    level.gain.setValueAtTime(0, start)
    node.frequency.setValueAtTime(points[0][2], start)
    for (const [t, gain, hz] of points) {
      const time = start + t * duration
      level.gain.linearRampToValueAtTime(gain, time)
      node.frequency.exponentialRampToValueAtTime(hz, time)
    }
  }

  switch (kind) {
    case 'moonfall':
      shape(bass, [[0, 0, 148], [.225, .065, 58], [.233, .18, 105], [.28, .09, 44], [.6, 0, 32]])
      shape(filter, [[0, 0, 320], [.225, .1, 1180], [.233, .31, 460], [.3, .15, 2900],
        [.44, .09, 640], [.58, .14, 1460], [.76, .07, 490], [.84, .065, 1600], [1, 0, 320]])
      break
    case 'blackHole':
      filter.type = 'bandpass'
      filter.Q.value = 3
      shape(filter, [[0, 0, 1100], [.15, .16, 580], [.48, .27, 215], [.79, .34, 660], [.86, 0, 1600],
        [.876, .26, 800], [.94, .12, 118], [1, 0, 90]])
      shape(bass, [[0, 0, 41], [.32, .055, 68], [.78, .09, 96], [.86, 0, 142],
        [.87, 0, 125], [.876, .2, 65], [.91, .095, 41], [1, 0, 32]])
      break
    case 'cataclysm':
      shape(bass, [[0, 0, 196], [.003, .14, 104], [.04, .1, 49], [.16, .055, 34], [.5, 0, 30]])
      shape(filter, [[0, 0, 3400], [.002, .16, 3000], [.03, .34, 540], [.14, .3, 185],
        [.24, .24, 450], [.46, .18, 110], [.64, .06, 610], [1, 0, 160]])
      break
    case 'armageddon': {
      // Accentuate a handful of visible strikes with the same two voices at every upgrade.
      const tone: Point[] = [[0, 0, 110]]
      const roar: Point[] = [[0, 0, 320], [.13, .09, 1600]]
      const stride = duration < 1 ? 4 : 1
      for (let i = 0; i < count; i += stride) {
        const hit = meteorImpact(i, count)
        const large = i % 4 === 0
        if (!large && Math.random() < .55) continue
        const tail = Math.min(.09, .7 * stride / count)
        const weight = large ? .9 + Math.random() * .2 : .45 + Math.random() * .28
        tone.push([hit, 0, 210], [hit + .002, .15 * weight, large ? 105 : 164], [hit + tail, 0, 42])
        roar.push([hit, .08, 1150], [hit + .002, .21 * weight, 1820], [hit + tail * .55, .19, 190])
      }
      roar.push([1, 0, 170])
      shape(bass, tone)
      shape(filter, roar)
    }
  }
  for (const source of [air, bass]) {
    source.start(start)
    source.stop(end)
  }
  function stop() {
    air.onended = null
    for (const source of [air, bass]) {
      source.stop()
      source.disconnect()
    }
  }
  return { source: air, stop }
}
