import type { SoundScene } from './sound-scene.ts'

const between = (min: number, max: number) => min + Math.random() * (max - min)

function pulse(gain: AudioParam, time: number, peak: number, rise: number, decay: number) {
  gain.setValueAtTime(0, time)
  gain.linearRampToValueAtTime(peak, time + rise)
  gain.exponentialRampToValueAtTime(.00001, time + rise + decay)
}

export function createAmbience(context: AudioContext, output: AudioNode) {
  const noise = context.createBuffer(1, 60000, 16000)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  const wind = context.createBufferSource()
  const air = context.createBiquadFilter()
  const breeze = context.createGain()
  const local = context.createGain()
  local.connect(output)
  breeze.gain.value = 0
  wind.buffer = noise
  wind.loop = true
  wind.connect(air).connect(breeze).connect(output)
  wind.start()

  let scene: SoundScene
  let gust = 1
  let weather: number | undefined
  let nextAccent = context.currentTime + between(1, 4)
  let march: AudioBufferSourceNode | undefined
  const accents = new Set<AudioScheduledSourceNode>()

  function landscape() {
    const { distance, mountain, water, forest, inferno, battle, overview } = scene
    const now = context.currentTime
    const hz = (290 + 260 * mountain + 450 * water + 950 * forest - 130 * inferno) * gust
    const level = (.038 + .025 * distance + .035 * water + .045 * inferno) * (1 - .45 * battle)
    air.frequency.setTargetAtTime(hz, now, .55)
    air.Q.setTargetAtTime(10 * mountain, now, .55)
    breeze.gain.setTargetAtTime(level * Math.sqrt(320 / hz) * gust, now, .55)
    local.gain.setTargetAtTime(overview ? 0 : 1, now, .02)
  }

  function filtered(hz: number, resonance: number, envelope: GainNode) {
    const source = context.createBufferSource()
    const filter = context.createBiquadFilter()
    source.buffer = noise
    filter.frequency.value = hz
    filter.Q.value = resonance
    source.connect(filter).connect(envelope).connect(local)
    source.start(context.currentTime, between(0, 2))
    return source
  }

  function accent(source: AudioScheduledSourceNode, end: number) {
    accents.add(source)
    source.onended = () => accents.delete(source)
    source.stop(end)
  }

  function surroundings() {
    const { forest, town, water, mountain, inferno, distance, battle } = scene
    const total = mountain + forest + town + water + inferno
    const level = Math.min(1, total) * (1 - distance) * (1 - battle * .8)
    if (level < .08) return
    const pick = Math.random() * total - mountain
    const now = context.currentTime
    if (pick < forest) {
      const bird = context.createOscillator()
      const song = context.createGain()
      bird.connect(song).connect(local)
      const echo = pick < 0
      const note = echo ? between(630, 930) : between(1750, 3000)
      const count = echo ? 2 : Math.floor(between(1, 4))
      const length = echo ? .36 : .16
      for (let i = 0; i < count; i++) {
        const time = now + length * i
        bird.frequency.setValueAtTime(note * (echo ? 1 : between(.8, 1.15)), time)
        bird.frequency.exponentialRampToValueAtTime(note * 1.25, time + length * .22)
        bird.frequency.exponentialRampToValueAtTime(note * .72, time + length * .65)
        pulse(song.gain, time, (echo && i ? .004 : .014) * level, length * .16, length * .76)
      }
      bird.start(now)
      accent(bird, now + count * length)
    } else if (pick < forest + town) {
      const strikes = Math.random() < .5 ? 1 : 3
      const hz = strikes === 1 ? between(430, 680) : between(260, 360)
      const decay = strikes === 1 ? 1.5 : .16
      const spacing = between(.25, .38)
      for (const partial of [1, 2.71]) {
        const bell = context.createOscillator()
        const ring = context.createGain()
        bell.frequency.value = hz * partial
        bell.connect(ring).connect(local)
        for (let i = 0; i < strikes; i++) {
          pulse(ring.gain, now + i * spacing, .025 * level / partial, .003, decay / partial)
        }
        bell.start(now)
        accent(bell, now + (strikes - 1) * spacing + decay / partial + .01)
      }
    } else {
      const shape = context.createGain()
      if (pick < forest + town + water) {
        pulse(shape.gain, now, .09 * level, .34, 1.2)
        accent(filtered(between(780, 1700), 2, shape), now + 1.55)
      } else {
        shape.gain.value = 0
        for (let i = 0; i < 5; i++) {
          pulse(shape.gain, now + i * .09 + between(0, .04), between(.04, .16) * level, .001, .045)
        }
        accent(filtered(between(1900, 4100), 3, shape), now + .5)
      }
    }
  }

  function changeWeather() {
    gust = between(.68, 1.45)
    landscape()
    if (!scene.overview && context.currentTime >= nextAccent) {
      surroundings()
      nextAccent = context.currentTime + between(3, 10)
    }
    weather = window.setTimeout(changeWeather, between(1400, 3200))
  }

  // A single irregular train of footsteps gives way to slower booms at a distance.
  function crowd() {
    const { battle, distance, horde, overview } = scene
    const steps = horde * (1 - distance)
    const rumble = battle * distance
    if (march || overview || steps + rumble < .04) return
    const shape = context.createGain()
    let time = context.currentTime
    if (rumble > steps) {
      pulse(shape.gain, time, .38 * rumble, .06, .65)
      time += between(.75, 1.35)
      march = filtered(between(95, 155), 7, shape)
    } else {
      for (let i = 0; i < 5; i++) {
        pulse(shape.gain, time, between(.12, .3) * steps, .006, .09)
        time += between(.1, .17)
      }
      march = filtered(between(165, 285), 4, shape)
    }
    march.onended = () => {
      march = undefined
      crowd()
    }
    march.stop(time)
  }

  function update(next: SoundScene) {
    scene = next
    if (weather === undefined) changeWeather()
    else landscape()
    crowd()
  }

  function stop() {
    clearTimeout(weather)
    wind.stop()
    wind.disconnect()
    local.disconnect()
    if (march) {
      march.onended = null
      march.stop()
      march.disconnect()
    }
    for (const source of accents) source.stop()
    accents.clear()
  }

  return { update, stop }
}
