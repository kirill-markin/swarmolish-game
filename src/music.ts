import { createComposer, overlap, type Landscape } from './music-score.ts'
import type { Recording, renderBlock, Track } from './music/landscape.ts'
import { createPlayback } from './music/playback.ts'
import birds from './music/birds.mp3'
import crickets from './music/crickets.mp3'
import fire from './music/fire.mp3'
import rain from './music/rain.mp3'
import shore from './music/shore.mp3'
import stream from './music/stream.mp3'

const urls = { birds, crickets, fire, rain, shore, stream }

async function recording(context: AudioContext, name: Landscape, signal: AbortSignal): Promise<Recording> {
  const response = await fetch(urls[name], { signal, priority: 'low' })
  if (!response.ok) throw new Error(`Cannot load ${name} audio (HTTP ${response.status})`)
  const buffer = await context.decodeAudioData(await response.arrayBuffer())
  if (buffer.duration < 1) throw new Error(`Incomplete ${name} audio`)
  return { samples: buffer.getChannelData(0).slice(), rate: buffer.sampleRate }
}

export function createMusic(context: AudioContext, output: AudioNode) {
  const compose = createComposer(Math.random() * 2 ** 32)
  let lastSkip = -1

  function start() {
    const piece = compose()
    const playback = createPlayback(context, output, piece)
    const controller = new AbortController()
    const { signal } = controller
    let player: Worker | undefined
    let timer: number
    let block = 0, next = 0

    function stop(seconds: number) {
      controller.abort()
      player?.terminate()
      window.clearTimeout(timer)
      playback.stop(seconds)
    }

    function fail(error: unknown) {
      if (signal.aborted) return
      console.warn('Cannot play the landscape score.', error)
      stop(0)
    }

    async function prepare() {
      const worker = new Worker(new URL('./music/landscape.worker.ts', import.meta.url), { type: 'module' })
      player = worker
      worker.onerror = fail
      worker.onmessage = ({ data }: MessageEvent<ReturnType<typeof renderBlock>>) => {
        if (signal.aborted) return
        const end = playback.schedule(data, block++, Math.max(context.currentTime + .04, next))
        if (block === piece.blocks) {
          worker.terminate()
          timer = window.setTimeout(() => { current = start() }, (end - context.currentTime) * 1000)
        } else {
          next = end - overlap
          timer = window.setTimeout(() => worker.postMessage(null), (next - context.currentTime - 2) * 1000)
        }
      }
      const [main, background] = await Promise.all([
        recording(context, piece.primary, signal),
        piece.companion && recording(context, piece.companion, signal),
      ])
      if (signal.aborted) return
      worker.postMessage({ piece, main, background } satisfies Track,
        background ? [main.samples.buffer, background.samples.buffer] : [main.samples.buffer])
    }

    void prepare().catch(fail)
    return { celebrate: playback.celebrate, stop }
  }

  let current = start()
  function regenerate() {
    if (context.currentTime - lastSkip < .25) return false
    lastSkip = context.currentTime
    current.stop(.24)
    current = start()
    return true
  }

  return { celebrate: () => current.celebrate(), regenerate, stop: () => current.stop(0) }
}
