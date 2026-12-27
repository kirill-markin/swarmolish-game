import { generateLevel } from './generation/level.ts'
import { bindBrush } from './input/brush.ts'
import { createScene } from './rendering/scene.ts'
import { levelViewport, stepMs, type GameCommand, type GameSnapshot, type Level, type View } from './world.ts'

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
const number = document.querySelector('#level')!
const keeps = document.querySelector('#keeps')!
const count = document.querySelector('#count')!
const hits = document.querySelector('#hits')!
const hint = document.querySelector('#hint')!
const victory = document.querySelector<HTMLElement>('#victory')!
const worker = new Worker(new URL('./simulation/worker.ts', import.meta.url), { type: 'module' })
worker.onerror = event => report(event.message || 'The simulation worker failed to start.')
const send = (cmd: GameCommand) => worker.postMessage(cmd)

let level: Level
let view: View
let sessionId = 0
let previous: GameSnapshot | undefined
let current: GameSnapshot | undefined
let received = 0
const stop = bindBrush(canvas, () => view, send)

function recycle(snapshot: GameSnapshot) {
  const buffer = snapshot.data.buffer
  worker.postMessage({ type: 'recycle', buffer }, [buffer])
}

function resize() {
  stop()
  view = levelViewport(innerWidth, innerHeight, level)
  scene.resize(view, level)
}

function load(next: Level) {
  level = next
  resize()
  send({ type: 'load', sessionId: ++sessionId, level })
  if (previous) recycle(previous)
  if (current) recycle(current)
  previous = current = undefined
  number.textContent = String(level.number)
  keeps.textContent = String(level.buildings.length)
  count.textContent = hits.textContent = '0'
  hint.classList.remove('playing')
  victory.hidden = true
  canvas.inert = false
}

const reset = () => load(level)
document.querySelector('#reset')!.addEventListener('click', reset)
document.querySelector('#replay')!.addEventListener('click', reset)
document.querySelector('#next')!.addEventListener('click', () => {
  if (!victory.hidden) load(generateLevel(level.seed, level.number + 1))
})
window.addEventListener('keydown', e => {
  if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey && !e.repeat) reset()
})
window.addEventListener('resize', resize)

worker.onmessage = ({ data }: MessageEvent<GameSnapshot>) => {
  if (data.sessionId !== sessionId) return recycle(data)
  if (previous) recycle(previous)
  previous = current
  current = data
  received = performance.now()
  if (data.count !== previous?.count) {
    count.textContent = String(data.count)
    hint.classList.toggle('playing', data.count > 0)
  }
  if (data.hits !== previous?.hits) {
    hits.textContent = String(data.hits)
    keeps.textContent = String(data.hp.filter(value => value > 0).length)
  }
  if (data.hp.every(value => value === 0)) {
    stop()
    canvas.inert = true
    victory.hidden = false
  }
}

function render(time: number) {
  if (current) {
    const alpha = Math.min(1, Math.max(0, (time - received) / stepMs))
    scene.draw(view, previous ?? current, current, alpha, time)
  }
  requestAnimationFrame(render)
}

load(generateLevel(crypto.getRandomValues(new Uint32Array(1))[0], 1))
requestAnimationFrame(render)
