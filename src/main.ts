import { ranksFor, type Upgrade } from './progression.ts'
import { showVictory, victory } from './victory.ts'
import { assaultSection, protectedGround } from './fort.ts'
import { troop, type Troop } from './content/creatures.ts'
import { archerY } from './rendering/archer.ts'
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
const towers = document.querySelector('#towers')!
const menu = document.querySelector<HTMLDialogElement>('#menu')!
const count = document.querySelector('#count')!
const casualties = document.querySelector('#casualties')!
const hits = document.querySelector('#hits')!
const hint = document.querySelector('#hint')!
const action = document.querySelector('#action')!
const objective = document.querySelector('#objective')!
const rewards = new Map<number, Upgrade>()
const worker = new Worker(new URL('./simulation/worker.ts', import.meta.url), { type: 'module' })
worker.onerror = event => report(event.message || 'The simulation worker failed to start.')
const send = (cmd: GameCommand) => worker.postMessage(cmd)

const brushes = document.querySelector<HTMLElement>('#brushes')!
const slots = [document.querySelector<HTMLButtonElement>('#infantry')!, document.querySelector<HTMLButtonElement>('#archers')!]
let selected: Troop = troop.infantry

function select(kind: Troop) {
  selected = kind
  slots.forEach((slot, index) => slot.setAttribute('aria-pressed', String(kind === index)))
  send({ type: 'select', troop: kind })
}

for (const kind of [troop.infantry, troop.archer]) {
  const button = slots[kind]
  const portrait = button.querySelector('canvas')!.getContext('2d')!
  const frame = kind === troop.archer ? archerY + 5 * 32 : 0
  portrait.drawImage(scene.sheet, 32 + 5, frame + 1, 24, 24, 0, 0, 24, 24)
  button.onclick = () => select(kind)
}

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

function showObjectives(keepCount: number, guardCount: number, towerCount: number) {
  keeps.textContent = String(keepCount)
  guards.textContent = String(guardCount)
  towers.textContent = String(towerCount)
  if (towerCount) objective.textContent = 'Draw infantry inside the white ring'
  else if (level.fort && current?.hp[level.fort.keep] !== 0) objective.textContent = 'Rush the gate or draw beside a wall'
  else if (keepCount && guardCount) objective.textContent = 'Destroy all keeps and defeat all guards'
  else if (keepCount) objective.textContent = 'Destroy every keep'
  else if (guardCount) objective.textContent = 'Defeat every guard'
  else objective.textContent = ''
}

function load(next: Level) {
  level = next
  resize()
  send({ type: 'load', sessionId: ++sessionId, level: { ...level, upgrades: ranksFor(rewards) } })
  brushes.hidden = false
  select(selected)
  if (previous) recycle(previous)
  if (current) recycle(current)
  previous = current = undefined
  number.textContent = String(level.number)
  showObjectives(level.buildings.length, level.guards.length, level.towers.length)
  count.textContent = casualties.textContent = hits.textContent = '0'
  action.textContent = 'summon'
  hint.classList.remove('playing')
  menu.close()
  victory.close()
  canvas.inert = false
  updateDebug?.()
}

function reset() {
  load(level)
}

function jump(number: number) {
  load(generateLevel(level.seed, number))
}

function openMenu() {
  stop()
  menu.showModal()
  send({ type: 'pause' })
}

document.querySelector('#gear')!.addEventListener('click', openMenu)
document.querySelector('#resume')!.addEventListener('click', () => menu.close())
menu.onclose = () => {
  if (!menu.open) send({ type: 'resume' })
}
document.querySelector('#reset')!.addEventListener('click', reset)
document.querySelector('#replay')!.addEventListener('click', reset)
window.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
  if (e.target instanceof HTMLInputElement && e.target.type !== 'radio') return
  if (e.code === 'KeyR') reset()
  if (menu.open || victory.open || e.shiftKey) return
  if (e.code === 'Escape') {
    e.preventDefault()
    openMenu()
  }
  if (e.code === 'Digit1' || e.code === 'Numpad1') select(troop.infantry)
  if (e.code === 'Digit2' || e.code === 'Numpad2') select(troop.archer)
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
    data.hp.slice(0, level.buildings.length).filter(Boolean).length,
    data.guards.reduce((n, g) => g.hp > 0 ? n + 1 : n, 0),
    data.hp.slice(level.buildings.length).filter(Boolean).length,
  )
  if (!victory.open && isVictory(data)) {
    stop()
    menu.close()
    canvas.inert = true
    brushes.hidden = true
    showVictory(level, rewards, choice => {
      const next = generateLevel(level.seed, level.number + 1)
      if (choice) rewards.set(level.number, choice)
      load(next)
    })
  }
  hint.classList.toggle('playing', data.count > 0 || victory.open)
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
