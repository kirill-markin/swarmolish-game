import { biomeId } from '../src/content/biomes.ts'
import { settlementUnit } from '../src/content/creatures.ts'
import { unitCatalogs } from '../src/content/units.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import { bindSimulation } from '../src/simulation/worker-client.ts'
import { requestGround } from '../src/rendering/grounds.ts'
import * as battleUi from '../src/later-battle-ui.ts'
import { createScene } from '../src/rendering/scene.ts'
import { loadSheet, loadUnits } from '../src/rendering/sheets.ts'
import { levelViewport, projection, stepMs, stride, type GameSnapshot, type Level } from '../src/world.ts'

const controls = document.querySelector<HTMLFieldSetElement>('#runs')!
const canvas = document.querySelector<HTMLCanvasElement>('#game')!
const scene = createScene(canvas, document.querySelector<HTMLCanvasElement>('#ground')!, () => battleUi)
const [scenery, units] = await Promise.all([loadSheet('humans'), loadUnits('humans', false)])
while (!scene.prepareSheet(scenery)) await new Promise(requestAnimationFrame)
while (!scene.prepareUnits(units)) await new Promise(requestAnimationFrame)
scene.setSheet(scenery)
scene.setUnits(units)
let sessionId = 0

async function run(target: number) {
  const result = document.querySelector(`#result-${target}`)!
  const columns = target / 50
  const front = columns * 8 - 80
  const catalog = unitCatalogs.humans
  const roster = [catalog.opening.starter]
  const level: Level = {
    playerRace: catalog.race, roster,
    seed: 42, version: 2, race: 'humans', biome: biomeId.grassland, number: 2, width: 2 * (front + 240), height: 800,
    towers: [],
    buildings: [{ x: front + 135, y: 0, maxHp: 1000 }],
    guards: [{ x: front + 30, y: 0, creature: settlementUnit(catalog.race, catalog.guards[1]) }],
  }
  result.textContent = 'Warming up…'
  const view = levelViewport(canvas.clientWidth, canvas.clientHeight, level)
  scene.resize(view, level)
  controls.disabled = true
  await requestGround(level).catch((reason: Error) => {
    result.textContent = reason.message
    controls.disabled = false
    throw reason
  })

  const worker = new Worker(new URL('../src/simulation/worker.ts', import.meta.url), { type: 'module' })
  let frame = 0
  let finished = false
  const timeout = setTimeout(() => finish('Timed out waiting for the crowd check.'), 15000)
  const cancel = () => finish('Interrupted. Keep the tab visible and the window size fixed.')
  const fail = (event: ErrorEvent) => finish(event.message || 'Crowd check failed. See the console.')
  window.addEventListener('error', fail)
  window.addEventListener('resize', cancel)
  document.addEventListener('visibilitychange', cancel)

  function finish(message: string) {
    if (finished) return
    finished = true
    clearTimeout(timeout)
    cancelAnimationFrame(frame)
    worker.terminate()
    window.removeEventListener('error', fail)
    window.removeEventListener('resize', cancel)
    document.removeEventListener('visibilitychange', cancel)
    controls.disabled = false
    result.textContent = message
  }

  let previous: GameSnapshot | undefined
  let current: GameSnapshot | undefined
  let received = 0
  const { send, recycle, prepareDefenses } = bindSimulation(worker, data => {
    if (previous) recycle(previous)
    previous = current
    current = data
    received = performance.now()
  }, fail)

  try {
    await prepareDefenses()
  } catch (reason) {
    finish(reason instanceof Error ? reason.message : String(reason))
    return
  }
  if (finished) return
  const input = resolveBattleInput(level, catalog, roster)
  send({ type: 'load', sessionId: ++sessionId, level: input, paused: false })
  // Each vertical sweep places 50 soldiers. Leave the lower strip empty for the probe.
  for (let column = 0; column < columns; column++) {
    const x = front - column * 16
    send({ type: 'down', x, y: -228 })
    send({ type: 'up', x, y: 228 })
  }

  let warm: number | undefined
  let start: number | undefined
  let tick = 0, losses = 0, last = 0, frames = 0, slowest = 0
  let minActive = Infinity, maxActive = 0, minVisible = Infinity, maxVisible = 0
  let down: number | undefined
  let latency: number | undefined

  function render(time: number) {
    frame = requestAnimationFrame(render)
    if (!current) return
    const alpha = Math.min(1, Math.max(0, (time - received) / stepMs))
    scene.draw(view, previous ?? current, current, alpha, time)
    const drawn = performance.now()
    const { count, casualties, data } = current
    if (count + casualties < target) return
    warm ??= drawn
    if (drawn - warm < 1000) return
    if (start === undefined) {
      start = last = drawn
      tick = current.tick
      losses = casualties
      result.textContent = 'Measuring…'
    } else {
      frames++
      slowest = Math.max(slowest, drawn - last)
      last = drawn
    }

    let visible = 0
    for (let i = 0; i < count * stride; i += stride) {
      const x = view.cx + data[i]
      const y = view.cy + data[i + 1] * projection
      if (x < 0 || x >= view.w || y < 0 || y >= view.h) continue
      visible++
      if (down !== undefined && data[i + 1] > 280) latency ??= drawn - down
    }
    minActive = Math.min(minActive, count)
    maxActive = Math.max(maxActive, count)
    minVisible = Math.min(minVisible, visible)
    maxVisible = Math.max(maxVisible, visible)

    const seconds = (drawn - start) / 1000
    if (seconds >= 1 && down === undefined) {
      down = performance.now()
      send({ type: 'down', x: 0, y: 330 })
      send({ type: 'up', x: 0, y: 330 })
    }
    if (seconds < 4) return
    const brush = latency === undefined ? 'no troop observed' : `${latency.toFixed(1)} ms`
    finish([
      `Active ${minActive}–${maxActive}`, `visible ${minVisible}–${maxVisible}`, `${casualties - losses} fallen`,
      `${((current.tick - tick) / seconds).toFixed(1)} ticks/s`, `${(frames / seconds).toFixed(1)} FPS`,
      `slowest frame ${slowest.toFixed(1)} ms`, `brush ${brush}`, `${seconds.toFixed(2)} s`, `${view.w}×${view.h} px`,
    ].join(' · '))
  }

  frame = requestAnimationFrame(render)
}

for (const target of [1000, 5000]) {
  document.querySelector(`#run-${target}`)!.addEventListener('click', () => run(target))
}
