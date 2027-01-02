import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { sheetImage } from './artwork.mjs'
import { Canvas, Path2D } from '@napi-rs/canvas'
import { buildingShadow } from '../scripts/structure-shadows.ts'
import { enclose, originalFortProfile } from '../src/fort.ts'
import { citySections } from '../src/city-wall.ts'
import { createDefenses } from '../src/rendering/defenses.ts'
import { cityGate } from '../src/rendering/city-art.ts'
import { fortPoses, fortTile } from '../src/rendering/fort-art.ts'
import { bolt } from '../src/content/battle-rules.ts'
import { standFrame } from '../src/rendering/troop.ts'
import { closeScale, sentryShot, unitFrame } from '../src/rendering/unit-sheet.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { materialId } from '../src/content/materials.ts'
import { depthScale, terrainDepth } from '../src/rendering/atlas-depth.ts'
import { tileKey } from '../src/rendering/atlas-tiles.ts'
import { districtArt, previewState, settlementArt, settlementSprites } from '../src/rendering/settlement-art.ts'
import { drawStandingSites, projectSites } from '../src/rendering/site-art.ts'
import { buildingProfile } from '../src/rendering/foundations.ts'
import { sailTiles, siteDamageX, siteFrames, siteFrameWidth } from '../src/rendering/sheet.ts'
import { paintPropGround } from '../src/rendering/prop-ground.ts'
import { propFrame, propKinds, propTop, propWidth, propHeight } from '../src/rendering/prop-layout.ts'
import { bottomRows, contactStrip, contactInk } from '../src/rendering/contact.ts'
import { defenseShadows, siteShadow } from '../src/rendering/shadows.ts'
import { keepFrames } from '../src/rendering/soldier.ts'
import { wizardFrame } from '../src/rendering/wizard-frame.ts'
import { projection } from '../src/world-core.ts'
import { shotAngle, shotDirection } from '../src/rendering/archer.ts'

test('diagonal shots follow all four projected ground axes', () => {
  for (const x of [-1, 1]) for (const y of [-projection, projection]) {
    const angle = shotAngle(shotDirection(x, y))
    assert.ok(Math.abs(Math.cos(angle) * y - Math.sin(angle) * x) < 1e-8)
    assert.equal(Math.sign(Math.cos(angle)), x)
  }
})

test('every wizard casting gesture keeps the standing feet in all directions', async () => {
  const sheet = await sheetImage('wizard')
  const { width, height, feet, columns } = wizardFrame
  const ctx = new Canvas(width, height).getContext('2d')
  function pose(view, row) {
    ctx.clearRect(0, 0, width, height)
    ctx.drawImage(sheet, view * width, row * height, width, height, 0, 0, width, height)
    return ctx.getImageData(0, 0, width, height).data
  }
  // The moving hem may cover the boot tops. The soles stay exposed.
  const boots = (feet - 5) * width * 4
  for (let view = 0; view < columns; view++) {
    const standing = pose(view, 0)
    assert.ok(standing.subarray(boots).some(value => value), `missing soles in view ${view}`)
    let previous = standing
    for (const row of [3, 10, 5, 4, 11, 12]) {
      const cast = pose(view, row)
      assert.deepEqual(cast.subarray(boots), standing.subarray(boots), `feet moved in view ${view}, row ${row}`)
      assert.notDeepEqual(cast, previous, `missing gesture in view ${view}, row ${row}`)
      previous = cast
    }
  }
})

test('preview tiles share struck street props across zoom, late results and cancelled casts', () => {
  const sign = { kind: 'sign', x: 76, y: 56, variant: 3 }
  const lamp = { kind: 'lamp', x: 30, y: 39, variant: 2 }
  const village = { race: 'humans', buildings: [], towers: [], props: [{ props: [lamp, sign] }] }
  const hit = { ...village, props: [{ props: [lamp] }] }
  const tile = districtArt(village, undefined, 0)
  const sprites = () => new Set(settlementSprites(tile.layout, undefined).map(sprite => sprite.u))
  assert.equal(tile.refresh(hit, 2), true)
  assert.equal(tile.refresh(village, 1), false)
  assert.deepEqual(sprites(), new Set([propFrame(lamp).u]))
  assert.equal(tile.refresh(structuredClone(hit), 3), false)
  assert.equal(tile.layout, hit)
  assert.equal(tile.refresh(village, 4), true)
  assert.equal(tile.refresh(hit, 3), false)
  assert.deepEqual(sprites(), new Set([propFrame(lamp).u, propFrame(sign).u]))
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

test('neighboring homes keep distinct styles and the same foundation through damage and panning', () => {
  for (const race of ['humans', 'demons']) {
    const towers = [0, 60, 120].map(x => ({ kind: 'house', x, y: 0, maxHp: 100 }))
    const level = { race, seed: 417, buildings: [], towers }
    function styles(layout, cx, hp) {
      const sites = projectSites(layout, { cx, cy: 100 })
      const result = []
      drawStandingSites(sites, race, hp, 0, (...args) => result.push(Math.fround(args.at(-1))))
      return result
    }
    const intact = styles(level, 0, [100, 100, 100])
    assert.equal(new Set(intact).size, 3)
    for (const style of intact) assert.equal(-2 - Math.trunc(style), buildingProfile(race, 'house', 'wood'))
    assert.deepEqual(styles(structuredClone(level), 50, [0, 50, 25]), intact.slice(1))
  }
})

test('building and prop contacts keep their depth within a single pixel row', () => {
  const keep = { x: 0, y: 0, maxHp: 32, material: 'wood' }
  const stall = { kind: 'stall', x: 200, y: 16 }
  const level = { race: 'humans', buildings: [keep, { ...keep, y: -1 }], towers: [],
    props: [{ props: [stall, { ...stall, y: 15 }] }] }
  const solid = settlementSprites(level, undefined).filter(s => Number.isFinite(s.depth))
  for (const width of [siteFrameWidth, propWidth]) {
    const [back, front] = solid.filter(s => s.w === width)
    assert.equal(back.y, front.y)
    assert.equal(front.depth - back.depth, .5)
  }
})

test('lower walls cover ordinary joins while the nearer gatepost stays visible on both slopes', async () => {
  const sheet = await sheetImage('humans')
  const pixel = new Canvas(1, 1).getContext('2d')
  const keep = { x: 0, y: 0, maxHp: 32, material: 'wood' }
  function join(sprites, x, y) {
    const pair = sprites.filter(s => {
      if (s.depth === -Infinity || x < s.x || x >= s.x + s.w || y < s.y || y >= s.y + s.h) return false
      pixel.clearRect(0, 0, 1, 1)
      pixel.drawImage(sheet, s.u + x - s.x, s.v + y - s.y, 1, 1, 0, 0, 1, 1)
      return pixel.getImageData(0, 0, 1, 1).data[3] === 255
    })
    assert.equal(pair.length, 2)
    return pair
  }
  for (const [profile, rise] of [[2, 9], [3, 12]]) {
    const cityWall = { profile, center: keep, columns: 8, rows: 8, gates: [13, 18], posts: [27],
      material: materialId.wood, maxHp: 6, gateMaxHp: 6 }
    const city = settlementSprites({ race: 'humans', buildings: [], towers: [], cityWall }, undefined)
    const fort = enclose(keep, 0, 0, 20, profile)
    const castle = settlementSprites({ race: 'humans', buildings: [keep], towers: [], fort }, undefined)
    for (const x of [-96, 96]) for (const y of [-4 * rise, 4 * rise]) {
      const [back, front] = join(city, x, y - 8)
      assert.ok(back.y < front.y, `rear section covers the front at ${x}, ${y}`)
    }
    for (const [wall, post] of [join(castle, -48, 3 * rise - 8), join(city, -48, 6 * rise - 8), join(city, 48, 6 * rise - 8)]) {
      assert.ok(post.y < wall.y, 'the nearer wall covers the round gatepost')
    }
  }
})

test('diagonal sentries leave the near parapet intact and stand in front of the far wall', async () => {
  const size = fortTile * closeScale
  const ctx = new Canvas(size, size).getContext('2d')
  for (const race of ['humans', 'demons']) {
    const layout = JSON.parse(await readFile(new URL('../src/generated/' + race + '-architecture.json', import.meta.url)))
    for (const material of ['wood', 'stone']) {
      const frames = layout['fort-' + material]
      const sheet = await sheetImage(race + '-fort-' + material + '-architecture')
      function pixels({ u, v }) {
        const at = frames.findIndex((x, i) => i % 8 === 0 && x === u && frames[i + 1] === v)
        assert.ok(at >= 0)
        const [x, y, l, t, r, b] = frames.slice(at + 2, at + 8)
        ctx.clearRect(0, 0, size, size)
        ctx.drawImage(sheet, x, y, r - l, b - t, l, t, r - l, b - t)
        return ctx.getImageData(0, 0, size, size).data
      }
      for (let face = 0; face < 4; face++) for (let stage = 0; stage < 3; stage++) {
        const plain = pixels(fortPoses(material, face)[stage])
        const staffed = pixels(fortPoses(material, face + 4)[stage])
        assert.ok(staffed.some((value, i) => i % 4 === 3 && value > plain[i]))
        const coversWall = plain.some((value, i) => value !== staffed[i] && plain[i - i % 4 + 3] === 255)
        assert.equal(coversWall, face >= 2, `${race} ${material} face ${face} stage ${stage}`)
      }
    }
  }
})

test('ordinary firing posts use archers on all eight faces with one wall sprite per section', () => {
  const cityWall = { profile: 3, center: { x: 0, y: 0 }, columns: 9, rows: 9, cuts: [3, 3, 3, 3],
    gates: [], posts: [1, 4, 7, 10, 14, 17, 20, 23], material: materialId.stone, maxHp: 10, gateMaxHp: 6 }
  const defenses = createDefenses({ race: 'humans', cityWall })
  const sections = citySections(cityWall)
  const frames = []
  defenses.draw(undefined, undefined, 0, true, () => {}, (index, x, y, u, v) => {
    const section = sections[index]
    if (section.post && !section.straight) {
      const face = Number(section.vertical) + (section.side.startsWith('n') ? 2 : 0)
      assert.deepEqual({ u, v }, fortPoses('stone', 4 + face)[0])
    }
    frames.push(index)
  })
  assert.deepEqual(frames, sections.map(s => s.index))
  assert.equal(defenses.sentryCount, 4)
})

test('straight gates clear the road when opened and lose both posts on breach', async () => {
  const cityWall = { profile: 3, center: { x: 0, y: 0 }, columns: 9, rows: 9, cuts: [3, 3, 3, 3],
    gates: [4, 10, 17, 23], posts: [], material: materialId.stone, maxHp: 10, gateMaxHp: 6 }
  const sections = citySections(cityWall)
  const defenses = createDefenses({ race: 'humans', cityWall })
  const sheet = await sheetImage('humans')
  const ctx = new Canvas(64, 80).getContext('2d')
  for (const index of cityWall.gates) {
    const gate = sections[index]
    function render(hp, open) {
      ctx.clearRect(0, 0, 64, 80)
      const state = { cityWall: { hp: sections.map(() => hp), open: sections.map(() => open) } }
      defenses.draw(undefined, state, 0, true, () => {}, (i, x, y, u, v, w, h, depth) => {
        if (i === index && depth !== undefined) ctx.drawImage(sheet, u, v, w, h, x - gate.x + 32, y - gate.y * projection + 56, w, h)
      })
    }
    const solid = (x, y) => ctx.getImageData(32 + x, 56 + y, 1, 1).data[3] > 0
    render(6, false)
    assert.ok(solid(0, -4))
    render(6, true)
    assert.ok(!solid(0, -4))
    for (const sign of [-1, 1]) {
      if (gate.vertical) assert.ok(solid(gate.side === 'ne' ? 10 : -10, sign * 12 - 4))
      else assert.ok(solid(sign * 24, -4))
    }
    render(0, false)
    assert.ok(!ctx.getImageData(0, 0, 64, 80).data.some(Boolean))
  }
})

test('straight sentries stay planted behind the near wall and above visible decks until destroyed', () => {
  const cityWall = { profile: 3, bastion: true, center: { x: 0, y: 0 }, columns: 56, rows: 50, cuts: [6, 5, 6, 5],
    gates: [], posts: [], material: materialId.stone, maxHp: 10, gateMaxHp: 6,
    ward: { split: false, gates: [], material: materialId.stone, maxHp: 10 } }
  const sections = citySections(cityWall)
  for (const side of ['se', 'nw', 'sw', 'ne']) {
    const post = sections.find(s => s.straight && s.side === side)
    cityWall.posts = [post.index]
    const defenses = createDefenses({ race: 'humans', cityWall })
    const view = { cx: 40 - post.x, cy: 40 - post.y * projection, w: 80, h: 60 }
    const shot = { x: post.x, y: post.y, toX: post.x + 100, toY: post.y, impact: bolt.flightTicks }
    for (const life of [10, 5, 1, 0]) {
      const hp = sections.map(s => s === post ? life : s.maxHp)
      const now = { tick: 0, bolts: [shot], cityWall: { hp, open: [] } }
      const walls = [], feet = []
      defenses.draw(view, now, 0, true, () => {}, (index, x, y, u, v, w, h, depth) => {
        if (index === post.index && depth !== undefined) walls.push(depth)
      })
      assert.equal(walls.length, life ? 1 : 0)
      const [wall] = walls
      for (const [tick, expected] of [[0, sentryShot], [3, sentryShot + 1], [7, standFrame]]) {
        defenses.drawSentries(view, { ...now, tick }, (x, depth, elevation, facing, frame) => {
          assert.equal(frame, expected)
          assert.ok(side === 'se' ? depth < wall : depth > wall)
          const tile = unitFrame('archer', facing, frame)
          feet.push([x, depth - elevation, tile.left, tile.feet])
        })
      }
      assert.equal(feet.length, life ? 3 : 0)
      if (life) assert.deepEqual(feet, [feet[2], feet[2], feet[2]])
    }
  }
})

test('preview gates cross a keep, street stall and coarse terrain at their projected columns', async t => {
  const sheet = await sheetImage('humans')
  globalThis.OffscreenCanvas = Canvas
  globalThis.document = { createElement: () => Object.assign(new Canvas(1, 1), { style: {} }) }
  globalThis.Path2D = Path2D
  t.after(() => { delete globalThis.document; delete globalThis.Path2D; delete globalThis.OffscreenCanvas })
  const cityWall = { profile: 3, center: { x: 68, y: 136 }, columns: 5, rows: 5, gates: [2, 7], posts: [],
    material: materialId.stone, maxHp: 6, gateMaxHp: 6 }
  const level = { race: 'humans', x: 16, y: 50, cityWall, towers: [],
    buildings: [{ x: 128, y: 45, maxHp: 32, material: 'stone' }],
    props: [{ props: [{ kind: 'stall', x: 128, y: 206 }] }] }
  const state = { hp: [32], cityWall: { hp: Array(20).fill(6), open: [] } }
  function preview(layout) {
    const art = settlementArt(layout, sheet, state)
    art.draw(() => undefined)
    return art
  }
  const together = preview(level)
  const walls = preview({ ...level, buildings: [], props: [] })
  const town = preview({ ...level, cityWall: undefined })
  const pixel = ({ canvas }, x, y) => canvas.getContext('2d').getImageData(
    x - parseInt(canvas.style.left), y - parseInt(canvas.style.top), 1, 1).data
  for (const [x, y, front] of [[138, 57, town], [152, 57, walls], [138, 115, walls], [152, 115, town]]) {
    assert.ok(pixel(town, x, y)[3] && pixel(walls, x, y)[3], `No overlap at ${x}, ${y}`)
    assert.notDeepEqual(pixel(town, x, y), pixel(walls, x, y))
    assert.deepEqual(pixel(together, x, y), pixel(front, x, y))
  }
  // Both pixels fall inside one 4×4 terrain sample, just above the keep's base.
  const key = tileKey({ left: 0, top: 0, size: 1024 })
  const ridge = y => terrainDepth(new Map([[key, { depth: new Int16Array(256 * 256).fill(y * depthScale) }]]), 1024)
  town.draw(ridge(71))
  assert.equal(pixel(town, 138, 57)[3], 0)
  assert.ok(pixel(town, 152, 57)[3])
  together.draw(ridge(73))
  assert.equal(pixel(together, 146, 57)[3], 0)
  assert.ok(pixel(together, 147, 57)[3])
})

test('captured buildings have native detail inside a world pixel on both close sheets', async () => {
  for (const race of ['humans', 'demons']) {
    const level = { race, buildings: [{ x: 0, y: 0, maxHp: 32, material: 'stone' }],
      towers: [{ x: 160, y: 0, maxHp: 32, kind: 'house', material: 'wood' }] }
    const layout = JSON.parse(await readFile(new URL('../src/generated/' + race + '-architecture.json', import.meta.url)))
    for (const { u, v } of settlementSprites(level, 'captured')) {
      const [name, frames] = Object.entries(layout).find(([, cells]) =>
        cells.some((x, i) => i % 8 === 0 && x === u && cells[i + 1] === v))
      const at = frames.findIndex((x, i) => i % 8 === 0 && x === u && frames[i + 1] === v)
      const [x, y, left, top, right, bottom] = frames.slice(at + 2, at + 8)
      const sheet = await sheetImage(race + '-' + name + '-architecture')
      const w = right - left, h = bottom - top
      const ctx = new Canvas(w, h).getContext('2d')
      ctx.drawImage(sheet, x, y, w, h, 0, 0, w, h)
      const { data } = ctx.getImageData(0, 0, w, h)
      let fineEdges = 0
      for (let j = 0; j < h; j++) for (let i = 1; i < w; i++) {
        const k = (j * w + i) * 4
        if ((left + i) % 4 && data[k + 3] === 255 && data[k - 1] === 255 && data[k] !== data[k - 4]) fineEdges++
      }
      assert.ok(fineEdges > w, race + ' ' + name + ' rubble only has coarse edges')
    }
  }
})

test('contact shadows round both rear corners without covering supports or closing the gap', () => {
  const canvas = new Canvas(64, 32)
  const ctx = canvas.getContext('2d')
  ctx.fillRect(10, 4, 16, 16)
  ctx.fillRect(38, 4, 16, 16)
  contactStrip(ctx, bottomRows(canvas), 0, 0, { thickness: 6, ink: contactInk }, () => true)
  const alpha = (x, y) => ctx.getImageData(x, y, 1, 1).data[3]
  for (const x of [9, 54]) {
    assert.ok(alpha(x, 14) > 0)
    assert.ok(alpha(x, 14) < alpha(x, 20))
  }
  assert.equal(alpha(10, 19), 255)
  assert.equal(alpha(32, 20), 0)

  // A lower foot must not cast through a narrow gap onto the far side.
  ctx.clearRect(0, 0, 64, 32)
  ctx.fillRect(10, 4, 16, 8)
  ctx.fillRect(30, 4, 16, 18)
  contactStrip(ctx, bottomRows(canvas), 0, 0, { thickness: 4, ink: contactInk }, () => true)
  assert.ok(alpha(26, 12) && alpha(29, 22))
  assert.equal(alpha(26, 22), 0)
})

test('building contact follows both slopes of a 2:1 foundation and stops at raised eaves', t => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  t.after(() => { globalThis.OffscreenCanvas = previous })
  const source = new Canvas(192, 128)
  const ctx = source.getContext('2d')
  const feet = 24
  ctx.translate(source.width / 2, feet * 4)
  ctx.fillRect(-96, -64, 192, 16)
  const base = x => 12 - Math.floor(Math.abs(x) / 2)
  for (let x = -72; x <= 72; x++) ctx.fillRect(x, -48, 1, 48 + base(x))

  const { canvas } = buildingShadow('demons', 'manor', 'stone', source, feet)
  const { left, top } = siteShadow('manor', 'stone')
  const alpha = (x, y) => canvas.getContext('2d').getImageData(left * 4 + x, top * 4 + y, 1, 1).data[3]
  for (let x = -72; x <= 72; x++) assert.equal(alpha(x, base(x)), parseInt(contactInk.slice(-2), 16), 'column ' + x)
  for (const x of [-88, 88]) assert.equal(alpha(x, -48), 0)
  assert.equal(alpha(-36, 20), 0)
  assert.ok(alpha(36, 0) > 0)
})

test('street furniture touches its dark ground strip and gate openings stay clear', async t => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  t.after(() => { globalThis.OffscreenCanvas = previous })
  const ctx = new Canvas(78, 64).getContext('2d')
  const close = new Canvas(256, 256).getContext('2d')
  for (const race of ['humans', 'demons']) {
    const sheet = await sheetImage(race)
    const feet = race === 'humans' ? { stall: 3, fence: 3 } : { fence: 2, cart: 1, yard: 3 }
    for (const kind of propKinds) for (const variant of [0, 1, 2, 3]) {
      const prop = { x: 0, y: 0, kind, variant }
      const { u, v } = propFrame(prop)
      const block = { left: 0, top: 0, right: 0, bottom: 0, props: [prop] }
      const level = { race, terrain: { world: { origin: { x: 32, y: 64 }, props: [block] } } }
      ctx.clearRect(0, 0, 64, 64)
      paintPropGround(() => ctx, level, 0, 0, 64, 64, 1)
      ctx.drawImage(sheet, u, v, propWidth, propHeight, 32 - propWidth / 2, 32 - propTop, propWidth, propHeight)
      const { data } = ctx.getImageData(0, 0, 64, 64)
      let underneath = 0, beside = 0
      for (let k = 3; k < data.length; k += 4) {
        if (data[k] < 120 || data[k] >= 180) continue
        const above = k - 64 * 4
        if (data[above] === 255) underneath++
        else {
          assert.ok([above - 4, above + 4, k - 4, k + 4].some(i => data[i] === 255), race + ' detached ' + kind)
          beside++
        }
      }
      assert.ok(underneath && beside, race + ' missing contact below or beside ' + kind)
      close.clearRect(0, 0, 256, 256)
      paintPropGround(() => close, level, 0, 0, 256, 256, .25)
      const { data: shadow } = close.getImageData(0, 0, 256, 256)
      const dark = new Uint8Array(256)
      for (let k = 3; k < shadow.length; k += 4) {
        if (shadow[k] >= 120 && shadow[k] < 180) dark[(k >> 2) % 256] = 1
      }
      const supports = kind === 'bench' || kind === 'planter' ? 2 : feet[kind] ?? 1
      assert.equal(dark.filter((v, i) => v && !dark[i - 1]).length, supports, race + ' ' + kind)
    }
    for (const layout of Object.values(defenseShadows)) {
      const { fort, city, gate } = layout
      for (const { u, v, width, height } of Object.values(layout).flat()) {
        ctx.clearRect(0, 0, width, height)
        ctx.drawImage(sheet, u, v, width, height, 0, 0, width, height)
        const { data } = ctx.getImageData(0, 0, width, height)
        let darkest = 0
        for (let k = 3; k < data.length; k += 4) darkest = Math.max(darkest, data[k])
        assert.ok(darkest >= 100 && darkest < 180, race + ' missing or contaminated shadow at ' + [u, v])
      }
      for (const { u, v, left, height } of [gate, fort[9], fort[10], ...city.slice(cityGate)]) {
        ctx.clearRect(0, 0, 64, 64)
        ctx.drawImage(sheet, u + left - 4, v, 8, height, 0, 0, 8, height)
        const { data } = ctx.getImageData(0, 0, 8, height)
        for (let k = 3; k < data.length; k += 4) assert.ok(data[k] < 100, race + ' blocked gate')
      }
    }
  }
})
