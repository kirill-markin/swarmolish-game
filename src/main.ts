import { assaultSection, protectedGround } from './fort.ts'
import { bindDebug } from './debug.ts'
import { generateLevel } from './generation/level.ts'
import { bindBrush } from './input/brush.ts'
import { createScene } from './rendering/scene.ts'
import { isVictory, levelViewport, stepMs, type GameCommand, type GameSnapshot, type Level, type Point, type View } from './world.ts'

function report(message: string) {
  const error = document.querySelector<HTMLElement>('#error')!
  error.textContent = message
  error.hidden = false
}

function newSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0]
}

window.addEventListener('error', event => report(event.message))

const canvas = document.querySelector<HTMLCanvasElement>('#game')!
const scene = createScene(canvas, document.querySelector<HTMLCanvasElement>('#ground')!)
const icon = document.querySelector<HTMLCanvasElement>('#knight')!.getContext('2d')!
icon.drawImage(scene.sheet, 4 * 32 + 7, 2, 18, 22, 0, 0, 18, 22)
const number = document.querySelector('#level')!
const keeps = document.querySelector('#keeps')!
const guards = document.querySelector('#guards')!
const count = document.querySelector('#count')!
const casualties = document.querySelector('#casualties')!
const hits = document.querySelector('#hits')!
const hint = document.querySelector('#hint')!
const action = document.querySelector('#action')!
const objective = document.querySelector('#objective')!
const victory = document.querySelector<HTMLElement>('#victory')!
const nextButton = document.querySelector<HTMLButtonElement>('#next')!
const worker = new Worker(new URL('./simulation/worker.ts', import.meta.url), { type: 'module' })
worker.onerror = event => report(event.message || 'The simulation worker failed to start.')
const send = (cmd: GameCommand) => worker.postMessage(cmd)

let level: Level
let view: View
let sessionId = 0
let previous: GameSnapshot | undefined
let current: GameSnapshot | undefined
let received = 0

function preview({ x, y }: Point): string {
  const { fort } = level
  if (!fort || current?.hp[fort.keep] === 0) return ''
  if (protectedGround(level, x, y)) return 'Protected'
  if (current && assaultSection(fort, current.wallHp, x, y) >= 0) return 'Breach'
  return ''
}

const { stop, refresh } = bindBrush(canvas, () => view, preview, send)
const updateDebug = import.meta.env.VITE_DEBUG !== 'false'
  ? bindDebug(() => level, jump, reset, () => load(generateLevel(newSeed(), level.number)))
  : undefined

function recycle(snapshot: GameSnapshot) {
  const buffer = snapshot.data.buffer
  worker.postMessage({ type: 'recycle', buffer }, [buffer])
}

function resize() {
  stop()
  view = levelViewport(innerWidth, innerHeight, level)
  scene.resize(view, level)
}

function showObjectives(keepCount: number, guardCount: number) {
  keeps.textContent = String(keepCount)
  guards.textContent = String(guardCount)
  if (level.fort && current?.hp[level.fort.keep] !== 0) objective.textContent = 'Rush the gate or draw beside a wall'
  else if (keepCount && guardCount) objective.textContent = 'Destroy all keeps and defeat all guards'
  else if (keepCount) objective.textContent = 'Destroy every keep'
  else if (guardCount) objective.textContent = 'Defeat every guard'
  else objective.textContent = ''
}

function load(next: Level) {
  level = next
  resize()
  send({ type: 'load', sessionId: ++sessionId, level })
  if (previous) recycle(previous)
  if (current) recycle(current)
  previous = current = undefined
  number.textContent = String(level.number)
  showObjectives(level.buildings.length, level.guards.length)
  count.textContent = casualties.textContent = hits.textContent = '0'
  action.textContent = 'summon'
  hint.classList.remove('playing')
  victory.hidden = true
  nextButton.disabled = level.number === Number.MAX_SAFE_INTEGER
  canvas.inert = false
  updateDebug?.()
}

function reset() {
  load(level)
}

function jump(number: number) {
  load(generateLevel(level.seed, number))
}

document.querySelector('#reset')!.addEventListener('click', reset)
document.querySelector('#replay')!.addEventListener('click', reset)
nextButton.addEventListener('click', () => {
  if (!victory.hidden) jump(level.number + 1)
})
window.addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement) return
  if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey && !e.repeat) reset()
})
window.addEventListener('resize', resize)

worker.onmessage = ({ data }: MessageEvent<GameSnapshot>) => {
  if (data.sessionId !== sessionId) return recycle(data)
  if (previous) recycle(previous)
  previous = current
  current = data
  if (data.wallHp.some((life, i) => !life && previous?.wallHp[i])) refresh()
  received = performance.now()
  if (data.count !== previous?.count) count.textContent = String(data.count)
  if (data.casualties !== previous?.casualties) {
    casualties.textContent = String(data.casualties)
    if (data.casualties && !previous?.casualties) action.textContent = 'reinforce'
  }
  if (data.hits !== previous?.hits) hits.textContent = String(data.hits)
  if (!previous || data.hp.some((life, i) => !life && previous!.hp[i])
    || data.guards.some((g, i) => !g.hp && previous!.guards[i].hp)) showObjectives(
    data.hp.reduce((n, hp) => hp > 0 ? n + 1 : n, 0),
    data.guards.reduce((n, g) => g.hp > 0 ? n + 1 : n, 0),
  )
  if (victory.hidden && isVictory(data)) {
    stop()
    canvas.inert = true
    victory.hidden = false
  }
  hint.classList.toggle('playing', data.count > 0 || !victory.hidden)
}

function render(time: number) {
  if (current) {
    const alpha = Math.min(1, Math.max(0, (time - received) / stepMs))
    scene.draw(view, previous ?? current, current, alpha, time)
  }
  requestAnimationFrame(render)
}

load(generateLevel(newSeed(), 1))
requestAnimationFrame(render)
