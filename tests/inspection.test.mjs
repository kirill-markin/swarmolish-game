import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Canvas, loadImage, Path2D } from '@napi-rs/canvas'
import { inspectBody, covered } from '../src/input/inspect-field.ts'
import { browsingDepth } from '../src/rendering/inspection-depth.ts'
import { unitArt } from '../src/content/units.ts'
import { fieldArt, unitFrame, unitPageWidth } from '../src/rendering/unit-sheet.ts'
import { backgroundDepth, composeFrame } from '../src/rendering/frame.ts'
import { captureBodies, captureBuildings, drawSprite, frozenBodies, military, spriteBlend } from '../src/rendering/inspection-sprites.ts'
import { inspectionFocus, anatomicalPoint, projectedAnchor } from '../src/rendering/inspection-focus.ts'
import { macroPose } from '../src/rendering/macro-unit.ts'
import { enclose, originalFortProfile } from '../src/fort.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { battleSnapshots } from '../src/battle-snapshots.ts'
import { createKingdomStats } from '../src/kingdom-stats.ts'
import { materialId } from '../src/content/materials.ts'
import { terrainDepth } from '../src/rendering/atlas-depth.ts'
import { tileKey } from '../src/rendering/atlas-tiles.ts'
import { previewState, settlementArt, settlementPreviews, settlementSprites } from '../src/rendering/settlement-art.ts'
import { sailTiles, siteDamageX, siteFrames, siteFrameWidth } from '../src/rendering/sheet.ts'
import { keepFrames } from '../src/rendering/soldier.ts'
import { zoomAt } from '../src/input/atlas.ts'

test.before(() => {
  globalThis.innerWidth = 1280
  globalThis.innerHeight = 720
  globalThis.OffscreenCanvas = Canvas
})

test.after(() => {
  delete globalThis.innerWidth
  delete globalThis.innerHeight
  delete globalThis.OffscreenCanvas
})

function cameraAt(position, anchor, zoom) {
  return {
    view: { x: position.x - anchor.x / zoom, y: position.y - anchor.y / zoom, zoom },
    anchor, panning: false, releasing: false, panRevision: 0,
    focus(point) { this.view = { ...point, zoom: this.view.zoom } },
  }
}

test('inspection follows the chosen far eye through occlusion and releases on zoom-out', async () => {
  const layout = JSON.parse(await readFile(new URL('../src/generated/humans-infantryVeteran-macro.json', import.meta.url)))
  const page = { race: 'humans', art: 'infantryVeteran', layout }
  const body = { feet: { x: 70215.25, y: -10850 }, elapsed: 0 }
  const pose = () => macroPose(page, 0, 1, { elapsedMs: body.elapsed, running: true, reducedMotion: false })
  const eye = () => {
    const { otherEye } = pose().landmarks
    return { x: body.feet.x + otherEye.x, y: body.feet.y + otherEye.y }
  }
  const anchor = { x: 184.25, y: -115.5 }
  const camera = cameraAt(eye(), anchor, 32)
  let loaded = false
  const focus = inspectionFocus(camera, assert.fail, () => body)
  const frame = time => focus.update(time, () => loaded ? pose() : undefined)
  assert.equal(frame(0), body)
  camera.view = zoomAt(camera.view, anchor, anchor, 64)
  loaded = true
  const phases = new Set()
  for (let time = 16; time <= 800; time += 16) {
    assert.equal(frame(time), body)
    const p = projectedAnchor(camera.view, anchor)
    assert.ok(Math.hypot(p.x - eye().x, p.y - eye().y) * camera.view.zoom < .001)
    phases.add(pose().landmarks.otherEye.visible)
  }
  assert.equal(phases.size, 2)
  camera.view = zoomAt(camera.view, anchor, anchor, .8)
  const free = camera.view
  assert.equal(frame(816), undefined)
  assert.equal(frame(832), undefined)
  assert.equal(camera.view, free)
})

test('a stride during post-pan settling moves the eye immediately and eases only the snap', async () => {
  const layout = JSON.parse(await readFile(new URL('../src/generated/humans-infantryVeteran-macro.json', import.meta.url)))
  const page = { race: 'humans', art: 'infantryVeteran', layout }
  for (const reducedMotion of [false, true]) {
    const body = { feet: { x: 0, y: 0 }, elapsed: 1000 / layout.fps - 8 }
    const pose = () => macroPose(page, 0, 1, { elapsedMs: body.elapsed, running: true, reducedMotion })
    const eye = pose().landmarks.eye
    const camera = cameraAt(eye, { x: 120, y: 0 }, 2048)
    const focus = inspectionFocus(camera, assert.fail, () => body)
    focus.update(0, pose)
    camera.panning = true
    camera.view = { x: eye.x + 24 / 2048, y: eye.y, zoom: 2048 }
    assert.equal(focus.update(16, pose), undefined)
    camera.panning = false
    let error = 24
    for (let time = 32; time <= 160; time += 16) {
      assert.equal(focus.update(time, pose), body)
      const mark = pose().landmarks.eye
      const next = Math.hypot(camera.view.x - mark.x, camera.view.y - mark.y) * 2048
      assert.ok(next <= error, `eye missed by ${next}px at ${time}ms`)
      if (time === 32) assert.ok(next > 0 && next < 24)
      error = next
    }
    assert.equal(pose().frame, reducedMotion ? 1 : 2)
    assert.ok(error < .001)
  }
})

test('a new visible body region can be locked, with local offsets preserved outside snap distance', () => {
  const pose = { landmarks: {
    eye: { x: -2, y: -9, visible: true },
    hidden: { x: 1, y: 1, visible: false },
    rearAnkle: { x: 1, y: 2, visible: true },
  } }
  assert.deepEqual(anatomicalPoint(pose, { x: 1, y: 1 }, .5), { part: 'rearAnkle', offset: { x: 0, y: -1 } })
  assert.deepEqual(anatomicalPoint(pose, { x: 1, y: 1.8 }, .5), { part: 'rearAnkle', offset: { x: 0, y: 0 } })
})

test('panning detaches the subject and retries ground detail while the tiles fade at fixed zoom', () => {
  const camera = cameraAt({ x: 10, y: -9 }, { x: 90, y: 27 }, 1024)
  const body = { feet: { x: 10, y: 0 }, elapsed: 0 }
  let ready = false, calls = 0
  const focus = inspectionFocus(camera, (x, y, radius) => {
    calls++
    assert.deepEqual([x, y, radius], [12, -9, 22 / 1024])
    if (ready) return { x: 12.01, y: -9 }
  }, point => point.x < 11 ? body : undefined)
  assert.equal(focus.update(0, () => undefined), body)
  camera.panRevision++
  camera.panning = true
  camera.view = { x: 12, y: -9, zoom: 1024 }
  assert.equal(focus.update(16, assert.fail), undefined)
  assert.equal(calls, 0)
  camera.panning = false
  focus.update(32, assert.fail)
  focus.update(48, assert.fail)
  assert.ok(calls >= 2)
  ready = true
  focus.update(64, assert.fail)
  assert.ok(camera.view.x > 12 && camera.view.x < 12.01)
  for (let time = 80; time <= 256; time += 16) focus.update(time, assert.fail)
  assert.deepEqual(camera.view, { x: 12.01, y: -9, zoom: 1024 })
})

test('crowd picking samples the actual packed pixels of two identical troops in depth order', async () => {
  const file = suffix => readFile(new URL('../src/generated/demons-worker-close.' + suffix, import.meta.url))
  const image = await loadImage(await file('webp'))
  const [u, v, left, top, right, bottom] = JSON.parse(await file('json')).slice(6, 12)
  const sprite = { image, u, v, width: right - left, height: bottom - top, scale: 4, x: 0, y: 0 }
  const back = { sprite }, front = { sprite: { ...sprite, x: 3 } }
  const displayed = [back, front].map(body => ({ body, paint: (ctx, sample) => drawSprite(ctx, body.sprite, sample) }))
  const pick = (x, y) => inspectBody(displayed, { x, y }, 2048)
  const ctx = new Canvas(sprite.width, sprite.height).getContext('2d')
  ctx.drawImage(image, -u, -v)
  const pixels = ctx.getImageData(0, 0, sprite.width, sprite.height).data
  let overlap = false, gap = false
  for (let i = 3; i < pixels.length && !(overlap && gap); i += 4) {
    const x = Math.floor(i / 4) % sprite.width, y = Math.floor(i / 4 / sprite.width)
    if (x < 12 || !pixels[i]) continue
    const covered = pixels[i - 48] > 0
    if (covered ? overlap : gap) continue
    assert.equal(pick((x + .5) / 4, (y + .5) / 4), covered ? front : back)
    if (covered) {
      assert.equal(inspectBody(displayed.slice(0, 1), { x: (x + .5) / 4, y: (y + .5) / 4 }, 2048), back)
      overlap = true
    } else gap = true
  }
  assert.ok(overlap && gap)
})

test('a half-loaded close sprite keeps shared pixels opaque and both exposed edges pickable', () => {
  const image = new Canvas(4, 1)
  const ctx = image.getContext('2d')
  ctx.fillStyle = '#f00'
  ctx.fillRect(0, 0, 2, 1)
  const base = { image, x: 0, y: 0, width: 4, height: 1, scale: 1, u: 0, v: 0 }
  const fine = { ...base, image: new Canvas(8, 4), x: 1, scale: 4, width: 8, height: 4, weight: .5 }
  const blue = fine.image.getContext('2d')
  blue.fillStyle = '#00f'
  blue.fillRect(0, 0, 8, 4)
  const blend = spriteBlend()
  const paint = (ctx, view) => blend(ctx, base, fine, view)
  const output = new Canvas(16, 4).getContext('2d')
  output.imageSmoothingEnabled = false
  paint(output, { x: 0, y: 0, zoom: 4 })
  const [r, g, b, a] = output.getImageData(6, 2, 1, 1).data
  assert.ok(a >= 254 && Math.abs(r - 128) <= 1 && g === 0 && Math.abs(b - 128) <= 1)
  const body = { sprite: base }
  for (const x of [.5, 1.5, 2.5, 3.5]) {
    assert.equal(inspectBody([{ body, paint }], { x, y: .5 }, 2048), x < 3 ? body : undefined)
  }
})

test('late landmarks use the current screen radius and reject a snap beyond the edge', () => {
  for (const [anchor, dx, expected] of [[0, .5, 0], [635, .01, 0], [620, .005, .005]]) {
    const body = { feet: { x: 0, y: 0 }, elapsed: 0 }
    const camera = cameraAt(body.feet, { x: anchor, y: 0 }, 32)
    const focus = inspectionFocus(camera, assert.fail, () => body)
    focus.update(0, () => undefined)
    camera.view = zoomAt(camera.view, camera.anchor, camera.anchor, 64)
    focus.update(16, () => ({ landmarks: { paw: { x: dx, y: 0, visible: true } } }))
    assert.ok(Math.abs(projectedAnchor(camera.view, camera.anchor).x - expected) < 1e-8)
  }
})

test('browsing exposes gaps, tints behind a roof and canopy, and leaves nearer feet clear', () => {
  const view = { x: 70000, y: -10100, zoom: 32 }
  const ctx = new Canvas(96, 32).getContext('2d')
  ctx.imageSmoothingEnabled = false
  const image = new Canvas(3, 1)
  image.getContext('2d').fillRect(0, 0, 1, 1)
  const roof = { ...view, width: 3, height: 1, u: 0, v: 0, scale: 1, image, depth: view.y + 20 }
  const terrain = (x, y, w, h, depth) => {
    if (depth >= view.y + 12) return
    const path = new Path2D()
    path.rect(x, y, w, h)
    path.rect(x + 2, y, 1, 1)
    return path
  }
  const sample = i => [...ctx.getImageData(i * 32 + 16, 16, 1, 1).data]
  const draw = c => { c.fillStyle = '#fff'; c.fillRect(0, 0, 96, 32) }
  const render = browsingDepth(ctx).browse(view, [roof], terrain)
  render({ depth: view.y + 10, team: 0 }, draw)
  assert.ok(sample(0)[0] < sample(0)[1] && sample(0)[3] === 255)
  assert.deepEqual(sample(1), [255, 255, 255, 255])
  assert.ok(Math.abs(sample(2)[3] - 133) <= 2)
  assert.equal(covered([roof], { x: view.x + .5, y: view.y + .5 }), true)
  assert.equal(covered([roof], { x: view.x + 1.5, y: view.y + .5 }), false)
  render({ depth: view.y + 21, team: 1 }, draw)
  for (const i of [0, 1, 2]) assert.deepEqual(sample(i), [255, 255, 255, 255])
})

test('prop cutouts cover only their own quarter pixels over native terrain', () => {
  const view = { x: 70000, y: -10100, zoom: 32 }
  const ctx = new Canvas(64, 32).getContext('2d')
  ctx.imageSmoothingEnabled = false
  const image = new Canvas(4, 4)
  image.getContext('2d').fillRect(0, 1, 1, 1)
  const prop = { ...view, width: 4, height: 4, u: 0, v: 0, scale: 4, image, depth: view.y + 20 }
  const render = browsingDepth(ctx).browse(view, [prop], (x, y, w, h, depth) => {
    assert.deepEqual([x, y, w, h], [view.x, view.y, 2, 1])
    if (depth >= view.y + 12) return
    const path = new Path2D()
    path.rect(x, y, w, h)
    path.rect(x + 1, y, 1, 1)
    return path
  })
  render({ art: 'civilian', depth: view.y + 10 }, c => { c.fillStyle = '#fff'; c.fillRect(0, 0, 64, 32) })
  const sample = (x, y) => [...ctx.getImageData(x, y, 1, 1).data]
  assert.deepEqual(sample(4, 12), [0, 0, 0, 255])
  assert.deepEqual(sample(12, 12), [255, 255, 255, 255])
  assert.deepEqual(sample(4, 4), [255, 255, 255, 255])
  assert.deepEqual(sample(36, 12), [0, 0, 0, 0])
  assert.equal(covered([prop], { x: view.x + .125, y: view.y + .375 }), true)
  assert.equal(covered([prop], { x: view.x + .375, y: view.y + .375 }), false)
})

test('district previews keep siege damage and show only rubble after capture, with or without walls', () => {
  const keep = { x: 0, y: 0, maxHp: 32, material: 'stone' }
  const mill = { x: 200, y: 0, maxHp: 32, kind: 'mill', material: 'wood' }
  const tower = siteFrames('mill', 'wood')
  const castle = keepFrames('stone')
  for (const fort of [undefined, enclose(keep, 0, 36, 20, originalFortProfile)]) {
    const level = { seed: 42, version: 2, number: 2, race: 'humans', width: 720, height: 400, fort,
      buildings: [keep], towers: [mill], guards: [] }
    const battle = createHorde(level, 1)
    const start = battle.snapshot()
    assert.equal(previewState(start), undefined)
    const preview = hp => settlementSprites(level, previewState({ ...start, hits: 1, hp }))
    const sails = sprites => sprites.some(s => s.u === sailTiles.u && s.v === sailTiles.v)
    const intact = settlementSprites(level, undefined)
    assert.ok(sails(intact))
    const damaged = preview([24, 16])
    assert.ok(damaged.some(s => s.u === castle.u && s.v === castle.damage))
    assert.ok(damaged.some(s => s.u === tower.u + siteDamageX + siteFrameWidth && s.v === tower.v))
    assert.ok(sails(damaged))
    assert.ok(!sails(preview([24, 8])))
    const ruined = preview([24, 0])
    assert.equal(ruined.length, damaged.length - 2)
    assert.ok(ruined.some(s => s.u === tower.u + siteDamageX - siteFrameWidth && s.v === tower.v && s.depth === -Infinity))
    battle.settle()
    const captured = settlementSprites(level, 'captured')
    assert.deepEqual(captured, settlementSprites(level, battle.snapshot()))
    assert.ok(captured.every(s => s.depth === -Infinity))
    const { u, v } = castle.collapse.at(-1)
    assert.ok(captured.some(s => s.u === u && s.v === v))
    assert.equal(captured.length, 2 + (fort ? fort.walls.length + 1 : 0))
  }
})

test('preview gates cross a keep, street stall and coarse terrain at their projected columns', async t => {
  const sheet = await loadImage(await readFile(new URL('../src/generated/humans.webp', import.meta.url)))
  globalThis.document = { createElement: () => Object.assign(new Canvas(1, 1), { style: {} }) }
  globalThis.Path2D = Path2D
  t.after(() => { delete globalThis.document; delete globalThis.Path2D })
  const cityWall = { center: { x: 68, y: 145 }, columns: 5, rows: 5, gates: [2, 7], posts: [],
    material: materialId.stone, maxHp: 6, gateMaxHp: 6 }
  const level = { race: 'humans', x: 17, y: 50, cityWall, towers: [],
    buildings: [{ x: 128, y: 94, maxHp: 32, material: 'stone' }],
    props: [{ props: [{ kind: 'stall', x: 128, y: 196 }] }] }
  const state = { hp: [32], cityWall: { hp: Array(20).fill(6), open: [] } }
  function preview(layout) {
    const art = settlementArt(layout, sheet, state)
    art.draw(() => undefined)
    return art
  }
  const together = preview(level)
  const walls = preview({ ...level, buildings: [], props: [] })
  const town = preview({ ...level, cityWall: undefined })
  for (const [x, y, front] of [[138, 98, town], [152, 98, walls], [138, 163, walls], [152, 163, town]]) {
    const pixel = ({ canvas }) => canvas.getContext('2d').getImageData(
      x - parseInt(canvas.style.left), y - parseInt(canvas.style.top), 1, 1).data
    assert.notDeepEqual(pixel(town), pixel(walls))
    assert.deepEqual(pixel(together), pixel(front))
  }
  // Both pixels fall inside one 4×4 terrain sample, just above the keep's base.
  const key = tileKey({ left: 0, top: 0, size: 1024 })
  together.draw(terrainDepth(new Map([[key, { depth: new Int16Array(256 * 256).fill(113) }]]), 1024))
  assert.equal(together.covers({ x: 146, y: 98 }), false)
  assert.equal(together.covers({ x: 147, y: 98 }), true)
})

test('a late victory preserves rebuilt district previews during a frozen pan until thaw', () => {
  const level = { race: 'humans', buildings: [{ x: 0, y: 0, maxHp: 32, material: 'stone' }], towers: [] }
  const owned = new Set([1])
  const invalidated = []
  const previews = settlementPreviews(owned, id => invalidated.push(id))
  const frames = battleSnapshots(createKingdomStats(undefined), {
    session: () => 7, hold() {}, lessons() {}, victory: assert.fail,
    present: frame => previews.present(1, frame),
    record(frame) {
      for (const id of frame.captures ?? []) {
        owned.add(id)
        frames.afterInspection(() => previews.capture(id))
      }
    },
  })
  const panTo = id => settlementSprites(level, previews.get(id))
  const region = { sessionId: 7, neighbors: [], erasedByBrush: 0 }
  frames.receive({ ...region, district: 2, hp: [16], hits: 1, wallHp: [] })
  frames.receive({ ...region, district: 1, hp: [0] })
  const before = panTo(2)
  const resume = frames.freeze()
  frames.receive({ ...region, district: 1, hp: [0], captures: [2] })
  assert.ok(owned.has(2))
  const rubble = panTo(1)
  assert.notDeepEqual(before, rubble)
  assert.deepEqual(panTo(2), before)
  assert.deepEqual(invalidated, [2])
  resume()
  assert.deepEqual(invalidated, [2, 2])
  assert.deepEqual(panTo(2), rubble)
})

test('north of the crop, an intact tower at -144 tints troops while rubble stays beneath terrain', () => {
  const sheet = new Canvas(2, 1)
  sheet.getContext('2d').fillRect(0, 0, 2, 1)
  const layer = { sheet, instances: new Float32Array([
    0, -300, 0, 0, 2, 1, backgroundDepth, 0,
    2, -300, 0, 0, 1, 1, -144, 0,
  ]), sceneryStart: 0, overlayStart: 16 }
  const buildings = captureBuildings({ layers: [layer] }, { x: 0, y: 1000 })
  assert.deepEqual(buildings.map(b => b.depth), [-Infinity, 856])
  const ctx = new Canvas(96, 32).getContext('2d')
  const render = browsingDepth(ctx).browse({ x: 0, y: 700, zoom: 32 }, buildings, (x, y, w, h, depth) => {
    if (depth >= 705) return
    const path = new Path2D()
    path.rect(x, y, w, h)
    path.rect(x + 1, y, 1, 1)
    return path
  })
  assert.equal(ctx.getImageData(48, 16, 1, 1).data[3], 0)
  render({ depth: 710, team: 0 }, actor => { actor.fillStyle = '#fff'; actor.fillRect(0, 0, 96, 32) })
  assert.ok(ctx.getImageData(80, 16, 1, 1).data[0] < 255)
  assert.deepEqual([...ctx.getImageData(16, 16, 1, 1).data], [255, 255, 255, 255])
})

test('a frozen resident stays untinted and disappears behind the near end of a sloping wall', () => {
  const view = { x: 0, y: 0, zoom: 32 }
  const sheet = new Canvas(3, 1)
  sheet.getContext('2d').fillRect(0, 0, 3, 1)
  const tile = unitFrame('civilian', 0, 0)
  const layer = {
    id: 8, sheet, instances: [0, 0, 0, 0, 3, 1, 10, .2], sceneryStart: 0, overlayStart: 8,
    count: 1, countryStart: 0, countryIds: [], targets: [0], poses: [fieldArt.indexOf('civilian') << 9],
    feet: [10], staged: [0, 0, unitPageWidth + tile.u, tile.v, tile.width, tile.height, 10, -1],
  }
  const [resident] = frozenBodies([layer], view, [sheet])(view)
  assert.equal(resident.art, 'civilian')
  assert.equal(resident.district, 8)
  const ctx = new Canvas(96, 32).getContext('2d')
  const render = browsingDepth(ctx).browse(view, captureBuildings({ layers: [layer] }, view), () => undefined)
  render(resident, c => { c.fillStyle = '#fff'; c.fillRect(0, 0, 96, 32) })
  assert.deepEqual([...ctx.getImageData(16, 16, 1, 1).data], [255, 255, 255, 255])
  assert.deepEqual([...ctx.getImageData(80, 16, 1, 1).data], [0, 0, 0, 255])
})

test('a wall hides a resident without blocking selection of a tinted soldier behind both', () => {
  const view = { x: 0, y: 0, zoom: 32 }
  const ctx = new Canvas(64, 32).getContext('2d')
  const image = new Canvas(1, 1)
  image.getContext('2d').fillRect(0, 0, 1, 1)
  const wall = { ...view, width: 1, height: 1, u: 0, v: 0, scale: 1, image, depth: 12 }
  const white = new Canvas(2, 1)
  const ink = white.getContext('2d')
  ink.fillStyle = '#fff'
  ink.fillRect(0, 0, 2, 1)
  const soldier = { art: 'worker', team: 0, depth: 9, sprite: { ...wall, image: white } }
  const resident = { art: 'civilian', depth: 10, sprite: { ...wall, image: white, width: 2 } }
  const render = browsingDepth(ctx).browse(view, [wall], () => undefined)
  const displayed = [soldier, resident].map(body => {
    const paint = (c, sample) => drawSprite(c, body.sprite, sample)
    render(body, paint)
    return { body, paint }
  })
  const [red, green] = ctx.getImageData(16, 16, 1, 1).data
  assert.ok(red < green)
  assert.equal(inspectBody(displayed, { x: .5, y: .5 }, view.zoom, military), soldier)
  const open = { x: 1.5, y: .5 }
  assert.equal(inspectBody(displayed, open, view.zoom, military), undefined)
  assert.equal(inspectBody(displayed, open, view.zoom), resident)
})

test('a frozen pan finds clipped bodies across districts and preserves submission order at equal depth', () => {
  const tile = unitFrame('worker', 0, 0)
  const layer = (x, depth) => ({
    count: 1, countryStart: 1, countryIds: [], targets: [1], poses: [unitArt.indexOf('worker') << 9], feet: [depth],
    staged: [x, -300, unitPageWidth + tile.u, tile.v, tile.width, tile.height, depth, 0],
  })
  const camera = { x: 0, y: 0, zoom: 32 }
  const visible = frozenBodies([layer(390, -270), layer(372, -270), layer(387, -270.5)], camera, [])
  assert.deepEqual(visible(camera), [])
  const crop = { ...camera, x: 411.5, y: -290 }
  const bodies = visible(crop)
  assert.deepEqual(bodies.map(b => b.sprite.x), [387, 390, 372])
  assert.equal(visible({ ...crop, x: 412 }).length, 2)
  assert.equal(visible(crop)[2], bodies[2])
})

test('the first pan keeps the animated entry body among identical overlapping targets', () => {
  const tile = unitFrame('worker', 2, 0)
  const pose = unitArt.indexOf('worker') << 9 | 256 | 2
  const sprite = [-tile.left, -tile.feet, unitPageWidth + tile.u, tile.v, tile.width, tile.height, 0, 0]
  const origin = { x: 0, y: 0 }
  const view = { x: 3, y: -8, zoom: 2048 }
  const layer = { id: 8, instances: new Float32Array(), shadowStart: 0, end: 0, count: 1,
    countryStart: 0, countryIds: [17], targets: [3], poses: [pose], feet: new Float32Array([0]), staged: sprite }
  const [entry] = captureBodies(composeFrame()([layer]), origin, [])
  entry.elapsed = 144
  const crowd = { ...layer, id: 9, count: 4, guards: [{ spawnedAt: 0 }], countryStart: 2, countryIds: [16, 17], targets: [-1, 3, 3, 3],
    poses: Array(4).fill(pose), feet: [0, 0, 0, 0], staged: Array(4).fill(sprite).flat() }
  const district = { ...layer, countryStart: 1 }
  const pan = { ...view, x: view.x + 1 / view.zoom }
  const shown = frozenBodies([crowd, district], origin, [], entry)(pan)
  assert.deepEqual(shown.map(body => body.elapsed), [0, 0, 0, 144, 0])
  assert.equal(shown[3], entry)

  const [troop] = captureBodies(composeFrame()([district]), origin, [])
  troop.elapsed = 160
  const promoted = frozenBodies([crowd, district], origin, [], troop)(pan)
  assert.deepEqual(promoted.map(body => body.elapsed), [0, 0, 0, 0, 160])
  assert.equal(promoted.at(-1), troop)
})

test('the first pan keeps a featured guard only until its slot is reused', () => {
  const tile = unitFrame('worker', 0, 0)
  const layer = (x, spawnedAt) => ({
    id: 8, instances: new Float32Array(), shadowStart: 0, end: 0, count: 1, countryStart: 1,
    guards: [{ spawnedAt }], targets: [-1], poses: [fieldArt.indexOf('worker') << 9],
    feet: new Float32Array([0]), staged: [x, 0, unitPageWidth + tile.u, tile.v, tile.width, tile.height, 0, 1],
  })
  const view = { x: 0, y: 0, zoom: 32 }
  const [entry] = captureBodies(composeFrame()([layer(0, 12)]), view, [])
  entry.elapsed = 144
  assert.equal(frozenBodies([layer(0, 12)], view, [], entry)(view)[0], entry)
  const pan = frozenBodies([layer(128, 24)], view, [], entry)
  assert.deepEqual(pan(view), [])
  const [replacement] = pan({ ...view, x: 128 })
  assert.equal(replacement.sprite.x, 128)
  assert.equal(replacement.spawnedAt, 24)
  assert.equal(replacement.elapsed, 0)
})
