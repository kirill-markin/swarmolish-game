import { bindBrush } from './input/brush.ts'
import { createScene } from './rendering/scene.ts'
import { stepMs, viewport, type Command, type Snapshot } from './world.ts'

function report(message: string) {
  const error = document.querySelector<HTMLElement>('#error')!
  error.textContent = message
  error.hidden = false
}

window.addEventListener('error', event => report(event.message))

const canvas = document.querySelector<HTMLCanvasElement>('#game')!
const scene = createScene(canvas, document.querySelector<HTMLCanvasElement>('#ground')!)
const icon = document.querySelector<HTMLCanvasElement>('#knight')!.getContext('2d')!
icon.drawImage(scene.sheet, 4 * 32 + 7, 2, 18, 22, 0, 0, 18, 22)
const count = document.querySelector('output#count')!
const hits = document.querySelector('output#hits')!
const hint = document.querySelector('#hint')!
let view = viewport(innerWidth, innerHeight)
scene.resize(view)
const worker = new Worker(new URL('./simulation/worker.ts', import.meta.url), { type: 'module' })
worker.onerror = event => report(event.message || 'The simulation worker failed to start.')
const send = (cmd: Command) => worker.postMessage(cmd)
const stop = bindBrush(canvas, () => view, send)
const reset = () => {
  stop()
  send({ type: 'reset' })
}
document.querySelector('#reset')!.addEventListener('click', reset)
window.addEventListener('keydown', e => {
  if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey && !e.repeat) reset()
})
window.addEventListener('resize', () => {
  stop()
  view = viewport(innerWidth, innerHeight)
  scene.resize(view)
})

let previous: Snapshot | undefined
let current: Snapshot | undefined
let received = 0
worker.onmessage = ({ data }: MessageEvent<Snapshot>) => {
  if (previous) {
    const buffer = previous.data.buffer
    worker.postMessage({ type: 'recycle', buffer }, [buffer])
  }
  previous = current
  current = data
  received = performance.now()
  if (data.count !== previous?.count) {
    count.textContent = String(data.count)
    hint.classList.toggle('playing', data.count > 0)
  }
  if (data.hits !== previous?.hits) hits.textContent = String(data.hits)
}

function render(time: number) {
  if (current) {
    const alpha = Math.min(1, Math.max(0, (time - received) / stepMs))
    scene.draw(view, previous ?? current, current, alpha)
  }
  requestAnimationFrame(render)
}
requestAnimationFrame(render)
