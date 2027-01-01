import type { SoundScene } from './sound-scene.ts'

const between = (min: number, max: number) => min + Math.random() * (max - min)

function pulse(gain: AudioParam, time: number, peak: number, rise: number, decay: number) {
  gain.setValueAtTime(0, time)
  gain.linearRampToValueAtTime(peak, time + rise)
  gain.exponentialRampToValueAtTime(.00001, time + rise + decay)
}

function noiseBuffer(context: AudioContext, length: number) {
  const noise = context.createBuffer(1, length, 16000)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  return noise
}

function filtered(context: AudioContext, noise: AudioBuffer, output: AudioNode) {
  const source = context.createBufferSource()
  const filter = context.createBiquadFilter()
  const envelope = context.createGain()
  source.buffer = noise
  source.connect(filter).connect(envelope).connect(output)
  return { source, filter, gain: envelope.gain }
}

export function createAmbience(context: AudioContext, output: AudioNode) {
  const noise = noiseBuffer(context, 60000)
  const wind = filtered(context, noise, output)
  wind.gain.value = 0
  wind.source.loop = true
  wind.source.start()
  const wash = context.createGain()
  wash.gain.value = 0
  wash.connect(output)
  const local = context.createGain()
  local.connect(output)

  let scene: SoundScene
  let gust = 1
  let weather: number | undefined
  let nextAccent = context.currentTime + between(1, 4)
  let wave: AudioBufferSourceNode | undefined
  const accents = new Set<AudioScheduledSourceNode>()

  function landscape() {
    const { distance, mountain, water, sea, forest, inferno, town } = scene
    const now = context.currentTime
    const hz = (280 + 220 * mountain + 360 * water + 510 * forest + 120 * town - 150 * inferno) * gust
    const level = .014 + .007 * mountain + .019 * sea + .036 * inferno
    const depth = 1 - .6 * distance
    wind.filter.frequency.setTargetAtTime(hz, now, .55)
    wind.gain.setTargetAtTime(level * Math.sqrt(320 / hz) * gust * depth, now, .55)
    wash.gain.setTargetAtTime((sea + .32 * water) * depth, now, .22)
    local.gain.setTargetAtTime(1 - distance, now, .08)
  }

  // The crest opens up into a thinner hiss as the water draws back.
  function swell() {
    const { sea, water } = scene
    if (wave || !(sea || water)) return
    const { source, filter, gain } = filtered(context, noise, wash)
    const ocean = sea > water
    const now = context.currentTime
    const span = ocean ? between(3.2, 5.3) : between(.85, 1.8)
    const crest = now + span * between(.25, .42)
    const peak = between(.035, .055)
    filter.detune.value = between(-200, 200)
    filter.frequency.setValueAtTime(ocean ? 200 : 550, now)
    filter.frequency.exponentialRampToValueAtTime(ocean ? 1050 : 1600, crest)
    filter.frequency.exponentialRampToValueAtTime(ocean ? 2600 : 1200, now + .68 * span)
    gain.setValueAtTime(0, now)
    gain.linearRampToValueAtTime(peak, crest)
    gain.exponentialRampToValueAtTime(peak * .24, now + .68 * span)
    gain.linearRampToValueAtTime(0, now + span)
    source.loop = true
    source.onended = () => {
      wave = undefined
      swell()
    }
    source.start(now, between(0, 2))
    source.stop(now + span)
    wave = source
  }

  function accent(source: AudioScheduledSourceNode, end: number) {
    accents.add(source)
    source.onended = () => accents.delete(source)
    source.stop(end)
  }

  function surroundings() {
    const { forest, town, mountain, inferno } = scene
    const total = mountain + forest + town + inferno
    const level = Math.min(1, total)
    if (level < .08) return
    const pick = Math.random() * total - mountain
    const now = context.currentTime
    if (pick < 0) {
      const { source, filter, gain } = filtered(context, noise, local)
      const hz = between(470, 850)
      filter.type = 'bandpass'
      filter.Q.value = 32
      filter.frequency.setValueAtTime(hz, now)
      filter.frequency.exponentialRampToValueAtTime(hz * between(.88, 1.14), now + 1.8)
      pulse(gain, now, .095 * level, .85, 2)
      source.start(now, between(0, .85))
      accent(source, now + 2.85)
    } else if (pick < forest * .4) {
      const bird = context.createOscillator()
      const song = context.createGain()
      bird.connect(song).connect(local)
      const note = between(1750, 3000)
      const count = Math.floor(between(1, 4))
      const gap = between(.15, .21)
      for (let i = 0; i < count; i++) {
        const time = now + gap * i
        bird.frequency.setValueAtTime(note * between(.8, 1.15), time)
        bird.frequency.exponentialRampToValueAtTime(note * between(1.16, 1.32), time + .035)
        bird.frequency.exponentialRampToValueAtTime(note * between(.66, .89), time + .104)
        pulse(song.gain, time, .009 * level, .026, .12)
      }
      bird.start(now)
      accent(bird, now + count * gap)
    } else if (pick >= forest && pick < forest + town) {
      if (Math.random() < .6) {
        const { source, filter, gain } = filtered(context, noise, local)
        filter.type = 'bandpass'
        filter.Q.value = 4
        const count = Math.floor(between(2, 4))
        let time = now
        for (let i = 0; i < count; i++) {
          filter.frequency.setTargetAtTime(between(320, 680), time, .15)
          pulse(gain, time, between(.031, .045) * level, between(.16, .24), .31)
          time += between(.56, .72)
        }
        source.start(now, between(0, 1.5))
        accent(source, time)
        return
      }
      const hz = between(430, 680)
      for (const partial of [1, 2.71]) {
        const bell = context.createOscillator()
        const ring = context.createGain()
        bell.frequency.value = hz * partial
        bell.connect(ring).connect(local)
        pulse(ring.gain, now, .018 * level / partial, .015, 1.5 / partial)
        bell.start(now)
        accent(bell, now + 1.5 / partial + .02)
      }
    } else {
      const { source, filter, gain } = filtered(context, noise, local)
      const leaves = pick < forest
      filter.type = leaves ? 'bandpass' : 'lowpass'
      filter.frequency.value = between(1900, 4100)
      gain.value = 0
      const count = Math.floor(between(3, 6))
      for (let i = 0; i < count; i++) {
        const time = now + i * (leaves ? .19 : .09) + between(0, .04)
        if (leaves) pulse(gain, time, between(.004, .011) * level, .045, .1)
        else pulse(gain, time, between(.04, .16) * level, .001, .045)
      }
      source.start(now, between(0, 2))
      accent(source, now + (leaves ? 1 : .5))
    }
  }

  function changeWeather() {
    gust = between(.85, 1.15)
    wind.source.playbackRate.setTargetAtTime(between(.91, 1.09), context.currentTime, .65)
    landscape()
    if (!scene.overview && context.currentTime >= nextAccent) {
      surroundings()
      nextAccent = context.currentTime + between(3, 10)
    }
    weather = window.setTimeout(changeWeather, between(1400, 3200))
  }

  function update(next: SoundScene) {
    scene = next
    if (weather === undefined) changeWeather()
    else landscape()
    swell()
  }

  function stop() {
    clearTimeout(weather)
    wind.source.stop()
    wind.filter.disconnect()
    wash.disconnect()
    local.disconnect()
    if (wave) {
      wave.onended = null
      wave.stop()
    }
    for (const source of accents) source.stop()
    accents.clear()
  }

  return { update, stop }
}

// One irregular train of footsteps gives way to slower booms at a distance.
export function createCrowd(context: AudioContext, output: AudioNode) {
  let noise: AudioBuffer | undefined
  let march: AudioBufferSourceNode | undefined
  let scene: SoundScene

  function stop() {
    if (!march) return
    march.onended = null
    march.stop()
    march.disconnect()
    march = undefined
  }

  function update(next: SoundScene) {
    scene = next
    if (scene.overview) return stop()
    const steps = scene.horde * (1 - scene.distance)
    const rumble = scene.battle * scene.distance
    if (march || steps + rumble < .04) return
    noise ??= noiseBuffer(context, 24000)
    const { source, filter, gain } = filtered(context, noise, output)
    let time = context.currentTime
    if (rumble > steps) {
      pulse(gain, time, between(.34, .42) * rumble, between(.04, .08), between(.48, .65))
      time += between(.75, 1.35)
      filter.frequency.value = between(95, 155)
      filter.Q.value = 7
    } else {
      const count = Math.floor(between(4, 7))
      for (let i = 0; i < count; i++) {
        pulse(gain, time, between(.12, .3) * steps, between(.004, .01), between(.06, .089))
        time += between(.1, .17)
      }
      filter.frequency.value = between(165, 285)
      filter.Q.value = 4
    }
    march = source
    source.onended = () => {
      march = undefined
      update(scene)
    }
    source.start(context.currentTime, between(0, .14))
    source.stop(time)
  }

  return { update, stop }
}
