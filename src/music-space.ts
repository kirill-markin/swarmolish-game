export function musicSpace(context: AudioContext, output: AudioNode) {
  const input = context.createWaveShaper()
  const ceiling = .1
  input.curve = Float32Array.from({ length: 513 }, (_, i) => ceiling * Math.tanh((i / 256 - 1) / ceiling))
  const tone = context.createBiquadFilter()
  tone.frequency.value = 1800
  tone.Q.value = -3
  input.connect(tone).connect(output)

  // Two unequal reflections feed the same darkening filter. Their combined feedback stays below unity.
  const room = context.createBiquadFilter()
  room.frequency.value = 1450
  room.Q.value = -4
  const feedback = context.createGain()
  feedback.gain.value = .34
  room.connect(feedback)
  for (const seconds of [.067, .103]) {
    const delay = context.createDelay(seconds)
    delay.delayTime.value = seconds
    tone.connect(delay).connect(room)
    feedback.connect(delay)
  }
  const reflections = context.createGain()
  reflections.gain.value = 0
  room.connect(reflections).connect(output)

  function shape(at: number, cutoff: number, wet: number) {
    tone.frequency.cancelScheduledValues(at).setTargetAtTime(cutoff, at, .55)
    reflections.gain.cancelScheduledValues(at).setTargetAtTime(wet / 2, at, .18)
  }

  function stop() {
    input.disconnect()
    tone.disconnect()
    feedback.disconnect()
    room.disconnect()
    reflections.disconnect()
  }
  return { input, shape, stop }
}
