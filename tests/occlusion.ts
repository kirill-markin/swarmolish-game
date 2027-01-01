import { citySections } from '../src/city-wall.ts'
import { materialId } from '../src/content/materials.ts'
import { biomeId } from '../src/content/biomes.ts'
import { ground } from '../src/content/ground.ts'
import { armySlot, unit as slot, unitCatalogs } from '../src/content/units.ts'
import { inspectLayers } from '../src/input/inspect-field.ts'
import { faction, settlementUnit, troop } from '../src/content/creatures.ts'
import { buildingCatalogs, type Outpost } from '../src/content/buildings.ts'
import { enclose, originalFortProfile } from '../src/fort.ts'
import { requestGround } from '../src/rendering/grounds.ts'
import { closeBatch } from '../src/rendering/close-art.ts'
import * as battleUi from '../src/later-battle-ui.ts'
import { createScene } from '../src/rendering/scene.ts'
import { loadSheet, loadUnits } from '../src/rendering/sheets.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { cellAt, tile, type Ground } from '../src/terrain.ts'
import { deathTicks, effectTicks, projection, stepMs, stride, summonTicks, type GameSnapshot, type Level } from '../src/world.ts'

const result = document.querySelector('#result')!
const canvas = document.querySelector<HTMLCanvasElement>('#game')!
const [humans, demons, humanUnits, demonUnits] = await Promise.all([
  loadSheet('humans'), loadSheet('demons'), loadUnits('humans', false), loadUnits('demons', false),
])
const districtGround = document.querySelector<HTMLCanvasElement>('#ground')!
const scene = createScene(canvas, districtGround, () => battleUi)
async function setSheet(sheet: ImageBitmap) {
  while (!scene.prepareSheet(sheet)) await new Promise(requestAnimationFrame)
  scene.setSheet(sheet)
}
await setSheet(humans)
for (const units of [humanUnits, demonUnits]) {
  while (!scene.prepareUnits(units)) await new Promise(requestAnimationFrame)
  scene.setUnits(units)
}
const gl = canvas.getContext('webgl2')!
const view = { w: 440, h: 320, cx: 190, cy: 165 }
const guard = settlementUnit('humans', unitCatalogs.humans.guards[1])
const keep = { x: 0, y: 0, maxHp: 500 }
const tower = { x: 180, y: 0, maxHp: 120 }
const fort = enclose(keep, 0, 36, 20, originalFortProfile)
// Keep the border forest clear of the health bars, which are sampled by alpha.
const level: Level = {
  seed: 42, version: 2, race: 'humans', biome: biomeId.grassland, number: 1, width: 552, height: 600, fort,
  buildings: [keep], towers: [tower], guards: [{ x: -160, y: 0, creature: guard }],
}
async function show(battle: Level) {
  scene.resize(view, battle)
  await requestGround(battle)
}
await show(level)
// A resident can stand over the exact ground pixels sampled below.
const start: GameSnapshot = { ...createHorde(level, 1).snapshot(undefined), civilians: [] }
const empty: GameSnapshot = { ...start, guards: [] }
const breached = { ...empty, wallHp: fort.walls.map(wall => wall.x === -72 && wall.y === -90 ? 0 : fort.maxHp) }

function pixel(frame: GameSnapshot, x: number, y: number, height: number) {
  scene.draw(view, frame, frame, 1, 0)
  return readPixel(x, y, height)
}

function readPixel(x: number, y: number, height: number) {
  const rgba = new Uint8Array(4)
  const col = view.cx + x, row = view.h - 1 - view.cy - Math.round(y * projection) + height
  if (col < 0 || col >= view.w || row < 0 || row >= view.h) throw new RangeError(`Sample outside viewport at ${col}, ${row}`)
  gl.readPixels(col, row, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
  return Array.from(rgba)
}

const failures: string[] = []
const samples: number[] = []
const friendly = [.24, .93, 1], enemy = [1, .42, .22]
type Subject = 'infantry' | 'archer' | 'guard' | 'impact' | 'arrow' | 'judge'
function check(name: string, x: number, y: number, tint: number[] | null, kind: Subject, height: number, frame?: GameSnapshot, offset?: number) {
  const background = frame ?? empty
  function actor(at: number): GameSnapshot {
    if (kind === 'guard') return { ...background, guards: [{ ...start.guards[0], x: at, y }] }
    if (kind === 'arrow') return { ...background, arrows: [{ x: at - 8, y, toX: at + 10, toY: y, impact: 6, target: 0, flaming: false }] }
    if (kind === 'impact') {
      // One tick later, the damage number leaves the sampled flash pixel clear.
      return {
        ...background, tick: background.tick + 1,
        damage: [{ x: at, y, tick: background.tick, amount: 11, kind: 'melee', flash: faction.player }],
      }
    }
    const unit = kind === 'judge' ? [at, y, Math.PI / 2, 0, -1, slot.legendary] : [at, y, 0, 0, -1, troop[kind]]
    return { ...background, count: 1, data: new Float32Array(unit) }
  }
  // Compare the same opaque pixel against clear ground, allowing for GPU rounding.
  // The fletching stays opaque when a half-pixel ground row rounds the shaft up.
  const dx = offset ?? (kind === 'arrow' ? -4 : 0)
  const base = pixel(background, x + dx, y, height)
  const control = background.cityWall ? -179 : -155
  const exposed = pixel(actor(control), control + dx, y, height)
  const actual = pixel(actor(x), x + dx, y, height)
  const expected = exposed.slice(0, 3).map((value, i) =>
    tint ? .52 * (.58 * value + .42 * tint[i] * 255) + .48 * base[i] : value)
  expected.push(tint ? .52 * 255 + .48 * base[3] : 255)
  if (exposed[3] !== 255 || expected.some((value, i) => Math.abs(actual[i] - value) > 2)) {
    failures.push(`${name} got ${actual}, expected ${expected.map(Math.round)}`)
  }
  if (!frame && kind !== 'impact') samples.push(...actor(x).data)
}

// Check the boot against a translucent pixel while the feet are behind the building's base.
function checkShadow(name: string, x: number, frame?: GameSnapshot) {
  const y = name === 'stables' ? 22 : 14, height = 1, bootOffset = -2
  shadow(name + ' edge', empty, x, y, -height)
  check(name + ' shadow', x - bootOffset, y, null, 'infantry', height, frame, bootOffset)
}

check('rear wall', -72, -101, friendly, 'infantry', 6)
check('exposed plume', -54, -105, null, 'infantry', 18)
check('side wall', -90, -10, friendly, 'archer', 8)
check('front wall', -36, 79, friendly, 'infantry', 6)
check('Judge boot behind wall', -60, 79, friendly, 'judge', 6, empty, 24)
check('Judge boot in front of wall', -60, 100, null, 'judge', 6, empty, 24)
check('in front', -62, 100, null, 'infantry', 6)
check('gatepost', 59, 79, friendly, 'infantry', 6)
check('open gate', 36, 79, null, 'infantry', 6)
check('keep', 0, -50, friendly, 'archer', 8)
// At the same ground row a soldier clears the side but stands behind the entrance.
check('keep entrance', 0, 32, friendly, 'archer', 12, empty)
check('keep flank', 45, 32, null, 'archer', 12, empty)
check('tower', 180, -30, friendly, 'infantry', 6)
check('Judge behind tower', 180, -30, friendly, 'judge', 28, empty)
checkShadow('tower', 215)
check('guard', -36, 78, enemy, 'guard', 12)
check('melee impact', 72, -101, friendly, 'impact', 13)
check('arrow in flight', -72, -101, friendly, 'arrow', 13)
check('breach', -72, -101, null, 'infantry', 6, breached)

const farContact = -43
const deflectionAt = (x: number) => ({ ...empty, deflections: [{ x, y: farContact, tick: empty.tick }] })
const exposedShield = pixel(deflectionAt(-155), -155, farContact, 10)
const keepPaint = pixel(empty, 0, farContact, 10)
const coveredShield = pixel(deflectionAt(0), 0, farContact, 10)
const shieldGray = .299 * exposedShield[0] + .587 * exposedShield[1] + .114 * exposedShield[2]
if (exposedShield[3] !== 255 || keepPaint[3] !== 255
  || coveredShield.slice(0, 3).some((value, i) => Math.abs(value - (.52 * shieldGray + .48 * keepPaint[i])) > 2)
  || coveredShield.every((value, i) => value === keepPaint[i])) {
  failures.push('Covered deflection should blend a neutral stationary badge at the north contact')
}

const unit = [-150, 100, 0, 0, -1, troop.infantry]
const single = { ...empty, count: 1, data: new Float32Array(unit) }
const pair = { ...empty, count: 2, data: new Float32Array([...unit, ...unit]) }
function checkOverlap(name: string, back: number[], front: number[], combined: number[]) {
  if (front[3] !== 255 || back[3] !== 255 || front.every((value, i) => value === back[i])) {
    failures.push(name + ' needs two distinct opaque samples')
  } else if (combined.some((value, i) => value !== front[i])) {
    failures.push(name + ' covered the nearer sprite')
  }
}

// These feet differ by less than half a pixel. The new recruit is submitted last.
const veteran = { ...single, troopIds: new Int32Array([17]) }
const neighbor = scene.district()
await setSheet(demons)
await setSheet(humans)
const imp = { id: 1, x: -150, y: 99.5, born: 0, facing: 3, phase: -1, slot: armySlot('demons', slot.worker) }
const country = { origin: { x: 0, y: 0 }, troops: [imp] }
const sampleCrowd = () => [11, 10, 9].map(height => readPixel(-150, 100, height))
const pickCrowd = () => inspectLayers(view.cx - 150, view.cy + Math.round(100 * projection) - 11, scene)
scene.draw(view, veteran, veteran, 1, 0)
const helmet = sampleCrowd()
for (const y of [99.5, 100.5]) {
  const behind = y < 100
  const compare = (name: string, other: number[][]) => {
    sampleCrowd().forEach((actual, i) => checkOverlap(name, behind ? other[i] : helmet[i], behind ? helmet[i] : other[i], actual))
  }
  const archer = [-150, y, 0, 0, -1, troop.archer]
  const visitor = { ...single, data: new Float32Array(archer), troopIds: new Int32Array([31]) }
  scene.draw(view, visitor, visitor, 1, 0)
  const cap = sampleCrowd()
  const mixed = { ...pair, data: new Float32Array([...unit, ...archer]) }
  scene.draw(view, mixed, mixed, 1, 0)
  compare('same district', cap)
  scene.draw(view, veteran, veteran, 1, 0, {
    neighbors: () => neighbor.overlay(7, level, view, demons, visitor, visitor, 1, 0),
  })
  compare('neighbor', cap)
  const hit = pickCrowd()
  if (hit?.subject.kind !== 'troop' || hit.subject.id !== (behind ? 17 : 31) || hit.id !== (behind ? undefined : 7)) {
    failures.push('Picked the wrong district at overlapping feet')
  }
  imp.y = y
  scene.draw(view, empty, empty, 1, summonTicks * stepMs, { country })
  const horns = sampleCrowd()
  scene.draw(view, veteran, veteran, 1, summonTicks * stepMs, { country })
  compare('open country', horns)
  const selected = pickCrowd()?.subject
  if (behind ? selected?.kind !== 'troop' : selected?.kind !== 'tool' || selected.tool !== imp.slot) {
    failures.push('Picked through the front soldier')
  }
}

for (const y of [98, 102]) {
  const arrows = [{ x: -158, y, toX: -140, toY: y, impact: 6, target: 0, flaming: false }]
  const helmet = pixel(single, -150, y, 13)
  const arrow = pixel({ ...empty, arrows }, -150, y, 13)
  const both = pixel({ ...single, arrows }, -150, y, 13)
  if (y < 100) checkOverlap('arrow behind soldier', arrow, helmet, both)
  else checkOverlap('soldier behind arrow', helmet, arrow, both)
}

function shadow(name: string, frame: GameSnapshot, x: number, y: number, below: number) {
  const alpha = pixel(frame, x, y, -below)[3]
  if (!alpha || alpha === 255) failures.push(`${name} expected translucent ground, got alpha ${alpha}`)
}
// Compare equal offsets beyond the Shieldbearer's contact shadow.
shadow('troop', single, -140, 100, 2)
if (pixel(single, -140, 100, -2)[3] !== pixel(pair, -140, 100, -2)[3]) failures.push('Stacked troop shadows darkened')
if (pixel(single, -160, 100, -2)[3]) failures.push('Troop cast toward the light')

// Sample below the feet on the lit scene's shadow side. Both actors stand on the same clear ground.
function contactCoverage(frame: GameSnapshot, offset: number, width: number, height: number) {
  const { x, y } = start.guards[0]
  scene.draw(view, frame, frame, 1, 0)
  const pixels = new Uint8Array(width * height * 4)
  gl.readPixels(view.cx + x + offset, view.h - view.cy - Math.round(y * projection) - 1 - height,
    width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  return pixels.filter((a, i) => i % 4 === 3 && a > 0 && a < 255).length / (width * height)
}
const resident: GameSnapshot = { ...empty, civilians: [{ ...start.guards[0], activity: 'idle' }] }
if (contactCoverage(empty, 0, 13, 4)) failures.push('Unexpected shadow on empty ground')
if (contactCoverage(start, 5, 8, 4) < .5) failures.push('Missing guard contact shadow')
if (contactCoverage(resident, 0, 4, 2) < .5) failures.push('Missing resident contact shadow')

shadow('front wall', empty, -40, 90, 7)
shadow('side wall', empty, 102, 0, 4)
shadow('tower', empty, 215, 0, 11)
shadow('keep turret', empty, 68, 0, 12)
shadow('gatepost', empty, 24, 90, 6)
if (pixel(empty, 36, 90, -2)[3]) failures.push('Gate shadow blocked the entrance')
const shots = {
  arrows: [{ x: -173, y: 100, toX: -128, toY: 100, impact: 6, target: 0, flaming: false }],
  shells: [{ x: 100, y: 200, tower: 0, impact: 10 }],
}
shadow('arrow', { ...empty, ...shots }, -145, 100, 4)
shadow('shell', { ...empty, ...shots }, 166, 100, 13)

const flaming = { ...shots.arrows[0], flaming: true }
const plainShaft = pixel({ ...empty, ...shots }, -154, 100, 22)
const litShaft = pixel({ ...empty, arrows: [flaming] }, -154, 100, 22)
if (plainShaft[3] || litShaft[0] < 235 || litShaft[1] < 100 || litShaft[3] !== 255) failures.push('Missing flame along arrow shaft')
const blast = { ...empty, deaths: new Float64Array([-150, 100, 0, 0, 1]) }
if (!pixel({ ...blast, tick: 4 }, -137, 100, 6)[3]) failures.push('Missing blast outside the fallen soldier')
if (pixel({ ...blast, tick: deathTicks }, -137, 100, 6)[3]) failures.push('Blast did not fade')
for (const kind of ['shieldWall', 'shields', 'wideBrush', 'sappers'] as const) {
  const pulse = { ...empty, effects: [{ x: -150, y: 100, tick: 0, kind }] }
  if (!pixel({ ...pulse, tick: 2 }, -150, 100, 10)[3]) failures.push('Missing effect for ' + kind)
  if (pixel({ ...pulse, tick: effectTicks }, -150, 100, 10)[3]) failures.push('Stale effect for ' + kind)
}

const hit = { ...empty, hp: [400, 120], tick: 1 }
const repaired = { ...hit, hp: [415, 120], tick: 61 }
if (pixel(empty, 0, 0, 123)[3]) failures.push('Keep bar visible before combat')
if (!pixel(hit, 0, 0, 123)[3] || readPixel(180, 0, 80)[3]) failures.push('Hit should reveal only the keep bar')
if (readPixel(0, 0, 128)[3] || readPixel(0, 0, 119)[3]) failures.push('Keep bar extends beyond its frame')
pixel(repaired, 0, 0, 123)
if (!pixel({ ...repaired, tick: 90 }, 0, 0, 123)[3]) failures.push('Repair did not extend keep bar visibility')
if (pixel({ ...repaired, tick: 140 }, 0, 0, 123)[3]) failures.push('Keep bar remained after combat')
if (!pixel({ ...repaired, hp: [415, 90], tick: 141 }, 180, 0, 80)[3]) failures.push('Missing damaged tower bar')
if (pixel({ ...empty, sessionId: 2 }, 180, 0, 80)[3]) failures.push('Tower bar carried over on replay')

const ruins = {
  ...empty, hp: [keep.maxHp, 0],
  wallHp: fort.walls.map(wall => wall.x === 90 && wall.y === 0 ? 0 : fort.maxHp),
}
scene.draw(view, ruins, ruins, 1, 0)
scene.draw(view, ruins, { ...ruins, tick: 30 }, 1, 1000)
if (readPixel(102, 0, -4)[3] || readPixel(215, 0, -11)[3]) failures.push('Standing shadows remained after collapse')

const reserve = { x: 125, y: 100, creature: settlementUnit('humans', troop.infantry), reserveFor: 0 }
const { outposts } = buildingCatalogs.humans
const kinds = Object.keys(outposts).filter(kind => kind !== 'bombard') as Outpost[]
for (const kind of kinds) {
  await show({ ...level, towers: [{ ...tower, kind }], guards: kind === 'barracks' ? [reserve] : [] })
  // Halls keep a yard in front, so sample the shadow beyond it.
  const hall = outposts[kind]![0].radius >= 30
  const shadowX = tower.x + (hall ? 52 : kind === 'house' ? 30 : 35)
  shadow(kind, empty, shadowX, 0, 12)
  check(kind, tower.x, -30, friendly, 'infantry', 6, empty)
  checkShadow(kind, shadowX, empty)
  // The house doorstep reaches 18 projected pixels. Check both sides of that edge.
  if (kind === 'house') check('house doorstep', tower.x, 34, friendly, 'archer', 12, empty)
  check(kind + ' front', tower.x, hall ? 48 : kind === 'house' ? 38 : 34, null, 'archer', 12, empty)
  scene.draw(view, empty, empty, 1, 0)
  const edge = new Uint8Array(8 * 12 * 4)
  gl.readPixels(view.cx + tower.x - 4, view.h - view.cy - 52, 8, 12, gl.RGBA, gl.UNSIGNED_BYTE, edge)
  if (edge.some(Boolean)) failures.push(kind + ' shows a bombard ring')

  if (kind === 'barracks') {
    const deployed = { ...start.guards[0], x: reserve.x, y: reserve.y, spawnedAt: 310 }
    const previous = { ...start, tick: 309, guards: [{ ...deployed, hp: 0, x: 55, spawnedAt: 150 }] }
    scene.draw(view, previous, { ...start, tick: 310, guards: [deployed] }, 0, 0)
    const center = new Uint8Array(4)
    gl.readPixels(view.cx + reserve.x, view.h - 1 - view.cy - Math.round(reserve.y * projection) + 27,
      1, 1, gl.RGBA, gl.UNSIGNED_BYTE, center)
    if (center[3] !== 255) failures.push('Reserve interpolated from the previous deployment')
  }
}

const woodland = { ...level, width: 456, height: 360, fort: undefined }
const cells = new Array<Ground>(woodland.width * woodland.height / tile ** 2).fill(ground.grass)
cells[cellAt(woodland, -114, -30)] = ground.tree
cells[cellAt(woodland, 102, -102)] = ground.mountain
await show({ ...woodland, terrain: { cells, trail: [] } })
check('tree canopy', -114, -40, friendly, 'infantry', 6, empty)
check('tree guard', -114, -40, enemy, 'guard', 12, empty)
check('tree arrow', -114, -40, friendly, 'arrow', 13, empty)
check('gap beside trunk', -106, -32, null, 'infantry', 3, empty, -2)
check('above canopy', -114, -60, null, 'infantry', 18, empty)
check('in front of tree', -114, -20, null, 'archer', 12, empty)
check('mountain peak', 102, -106, friendly, 'archer', 8, empty)
check('in front of peak', 102, -89, null, 'infantry', 12, empty)
if (pixel(empty, -4, 175, 6)[3] !== 255) failures.push('Missing canopy at the map edge')
for (const density of [2, 1]) {
  // Hold camera zoom at 1 so the inspection threshold cannot force a 2× actor canvas.
  scene.draw(view, empty, empty, 1, 0, { screen: { ...view, w: innerWidth }, density, atlasTerrain: density > 1 })
  const tree = new Uint8Array(4)
  gl.readPixels((view.cx - 114) * density, (view.h - 1 - view.cy + Math.round(40 * projection) + 6) * density,
    1, 1, gl.RGBA, gl.UNSIGNED_BYTE, tree)
  if (districtGround.hidden !== (density > 1) || tree[3] !== (density > 1 ? 0 : 255))
    failures.push(`District ground and tree did not switch together at ${density}×`)
}
const centerY = view.cy
view.cy = view.h + Math.round(40 * projection) + 3
scene.pan(view)
check('tree and feet below viewport', -114, -40, friendly, 'infantry', 6, empty)
view.cy = centerY

// Keep the root fixed so the isolated and overlapping crowns use the same art.
async function canopy(cells: Ground[], trail: { x: number, y: number }[]) {
  await show({ ...woodland, terrain: { cells, trail } })
  scene.draw(view, empty, empty, 1, 0)
  const pixels = new Uint8Array(24 * 24 * 4)
  gl.readPixels(view.cx + 66 - 12, view.h - 1 - view.cy - Math.round(-174 * projection) + 6,
    24, 24, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  return { rgba: new Uint32Array(pixels.buffer), bytes: pixels }
}
const isolated = new Array<Ground>(cells.length).fill(ground.grass)
// A trail clears only part of the border forest. Subtract the same clearing without the tree.
const trail = [{ x: 66, y: -186 }]
const clearing = await canopy(isolated, trail)
const forest = await canopy(isolated, [])
const edgeCells = isolated.slice()
edgeCells[cellAt(woodland, 66, -174)] = ground.tree
const crown = await canopy(edgeCells, trail)
const overlap = await canopy(edgeCells, [])
let covered = 0, obscured = 0
for (let i = 0; i < crown.rgba.length; i++) {
  if (crown.bytes[4 * i + 3] !== 255 || forest.bytes[4 * i + 3] !== 255) continue
  if (crown.rgba[i] === clearing.rgba[i] || crown.rgba[i] === forest.rgba[i]) continue
  covered++
  if (overlap.rgba[i] !== crown.rgba[i]) obscured++
}
if (!covered) failures.push('No distinct overlapping canopy pixels')
if (obscured) failures.push(`Upper forest covered ${obscured} of ${covered} lower tree pixels`)

const infernalCells = cells.map(cell => cell === ground.grass ? ground.ash : cell === ground.tree ? ground.needle : cell)
const inferno = { ...woodland, biome: biomeId.inferno, terrain: { cells: infernalCells, trail: [] } }
await show(inferno)
check('behind basalt needles', -114, -40, friendly, 'infantry', 6, empty)
check('in front of basalt needles', -114, -20, null, 'archer', 12, empty)
const humanGate = pixel(empty, 0, 0, 18)
await setSheet(demons)
await show({ ...inferno, race: 'demons' })
const hellPortal = pixel(empty, 0, 0, 18)
if (hellPortal[3] !== 255 || hellPortal.join() === humanGate.join()) failures.push('Missing demon keep')
check('behind Hell Portal', 0, -30, friendly, 'infantry', 6, empty)
check('in front of Hell Portal', 0, 60, null, 'infantry', 12, empty)
await setSheet(humans)
await show({ ...inferno, race: 'humans' })
if (pixel(empty, 0, 0, 18).join() !== humanGate.join()) failures.push('Human keep did not return')

const hill = new Array<Ground>(cells.length).fill(ground.grass)
for (let x = -138; x <= -78; x += tile) {
  for (let y = 30; y <= 102; y += tile) {
    hill[cellAt(woodland, x, y)] = y === 30 || y === 102 || x === -138 || x === -78 ? ground.cliff : ground.high
  }
}
hill[cellAt(woodland, -90, 30)] = ground.slope
const plateau = { ...woodland, terrain: { cells: hill, trail: [] } }
await show(plateau)
check('behind crest', -114, 18, friendly, 'infantry', 6, empty)
check('above crest', -114, 18, null, 'infantry', 18, empty)
check('on plateau', -114, 66, null, 'archer', 8, empty)
check('below cliff', -114, 114, null, 'infantry', 6, empty)
check('ramp', -90, 30, null, 'infantry', 6, empty)
check('leaving the ramp', -88, 42, null, 'infantry', 3, empty, -2)
const behind = { ...single, data: new Float32Array([-114, 18, 0, 0, -1, troop.infantry]) }
if (pixel(behind, -108, 18, -2)[3]) failures.push('Troop shadow on the crest')
const atop = { ...single, data: new Float32Array([-114, 66, 0, 0, -1, troop.infantry]) }
shadow('troop on plateau', atop, -108, 66, 2)
view.cy = view.h - 16
scene.pan(view)
check('crest with base off screen', -114, 18, friendly, 'infantry', 6, empty)
view.cy = centerY
scene.pan(view)
const groundContext = document.querySelector<HTMLCanvasElement>('#ground')!.getContext('2d')!
const surface = () => {
  scene.draw(view, empty, empty, 1, 0)
  return groundContext.getImageData(view.cx - 108, view.cy + 16, 1, 1).data.join()
}
const clear = surface()
const grove = hill.slice()
grove[cellAt(woodland, -114, 18)] = ground.tree
await show({ ...woodland, terrain: { cells: grove, trail: [] } })
if (surface() !== clear) failures.push('Tree shadow on the crest')
if (pixel(empty, -114, 18, 1)[3]) failures.push('Tree trunk in front of the crest')
if (!readPixel(-114, 18, 18)[3]) failures.push('Missing tree above the crest')

const cityWall = {
  center: keep, columns: 7, rows: 7, gates: [3, 10, 17, 24], posts: [0, 7, 14, 21],
  material: materialId.stone, maxHp: 40, gateMaxHp: 20,
}
await show({ ...level, fort: undefined, cityWall })
const slots = citySections(cityWall)
const closed = { hp: slots.map(w => w.maxHp), open: slots.map(() => false), breached: false }
const alarm = { ...empty, district: 17, cityWall: closed }
function withoutSpan(index: number) {
  return { ...alarm, cityWall: { ...closed, breached: true, hp: closed.hp.map((n, i) => i === index ? 0 : n) } }
}
// Sample the rendered gate and picking after the leaves reach each endpoint.
let gateTick = 0
function settleGate(frame: GameSnapshot) {
  const previous = { ...frame, tick: gateTick }
  scene.draw(view, previous, previous, 1, 0)
  gateTick += Math.ceil(300 / stepMs)
  return { ...frame, tick: gateTick }
}
for (const index of cityWall.gates) {
  const { x, y } = slots[index]
  const pick = () => inspectLayers(view.cx + x, view.cy + Math.round(y * projection) - 9, scene)
  const occupied = { ...empty, cityWall: { ...closed, open: slots.map(w => w.index === index) } }
  pixel(settleGate(occupied), x, y, 9)
  if (pick()) failures.push('Open passage picked at ' + index)
  const shut = settleGate(alarm)
  pixel(shut, x, y, 9)
  const door = pick()
  if (door?.id !== alarm.district || door.subject.kind !== 'defense' || door.subject.index !== index) {
    failures.push('Wrong district or closed gate at ' + index)
  }
  const row = view.cy + Math.round(y * projection)
  const cover = new Float32Array([view.cx + x, row - 10, 0, 0, 1, 2, row + 50, 0])
  const gap = new Float32Array(0)
  for (const outer of [cover, cover, gap, cover]) {
    scene.draw(view, shut, shut, 1, 0, { outer })
    if (!!readPixel(x, y, 9)[3] !== (outer === gap) || !!pick() !== (outer === gap)) {
      failures.push('Atlas depth disagrees with visible gate or picking at ' + index)
    }
  }
  check('closed gate ' + index, x, y - 8, friendly, 'infantry', 6, shut)
  check('gate front ' + index, x, y + 12, null, 'infantry', 6, shut)
  check('occupied gate ' + index, x, y - 8, null, 'infantry', 6, settleGate(occupied))
  const breach = withoutSpan(index)
  check('arrow through breach ' + index, x, y - 8, null, 'arrow', 13, breach)
  pixel(breach, x, y, 9)
  if (pick()) failures.push('Rubble picked at ' + index)
}

// On the southwest wall the upper-left span is submitted last.
const palisade = { ...cityWall, profile: 3 as const, material: materialId.wood }
await show({ ...level, fort: undefined, cityWall: palisade })
const [lower, upper] = citySections(palisade).slice(18, 20)
const joinX = (lower.x + upper.x) / 2, joinY = (lower.y + upper.y) / 2
function joinPixels(frame: GameSnapshot) {
  scene.draw(view, frame, frame, 1, 0)
  return [12, 13, 14].map(height => readPixel(joinX, joinY, height))
}
const upperOnly = joinPixels(withoutSpan(lower.index)), lowerOnly = joinPixels(withoutSpan(upper.index))
joinPixels(alarm).forEach((actual, i) => checkOverlap('palisade join', upperOnly[i], lowerOnly[i], actual))
const picked = inspectLayers(view.cx + joinX, view.cy + joinY * projection - 13, scene)?.subject
if (picked?.kind !== 'defense' || picked.index !== lower.index) failures.push('Picked the upper palisade through the lower span')

// A close-up keep and more than a batch of recruits must keep their own pages.
const citadel = { ...keep, y: -64 }
await show({ ...level, fort: undefined, buildings: [citadel], towers: [], guards: [] })
// Give the Judge a separate column so the wings cannot cover another sample.
const recruits = unitCatalogs.humans.order.map(({ art, slot }, i) =>
  [art === 'legendary' ? 185 : -150 + 80 * (i % 4), i < 4 ? 60 : 206, 0, 0, -1, slot])
const keepPosition = [citadel.x, citadel.y]
const subjects = [...recruits, keepPosition]
const screen = { cx: 175, cy: 140, w: 400, h: 280 }
function inspectRecruits(rows: number[][], time: number) {
  const snapshot = { ...empty, count: rows.length, data: new Float32Array(rows.flat()) }
  scene.draw(view, snapshot, snapshot, 1, time, { screen, density: 4 })
}
function sampleClose([x, y]: number[]) {
  const pixels = new Uint8Array(64 * 64 * 4)
  gl.readPixels(4 * (view.cx + x - 8), 4 * (view.h - view.cy - Math.round(y * projection) + 2),
    64, 64, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  return pixels
}
inspectRecruits(recruits, performance.now())
const native = subjects.map(sampleClose)
const deadline = performance.now() + 10000
let pending = subjects.map((_, i) => i)
while (pending.length && performance.now() < deadline) {
  await new Promise(requestAnimationFrame)
  inspectRecruits(recruits, performance.now())
  pending = pending.filter(i => !sampleClose(subjects[i]).some((v, j) => v !== native[i][j]))
}
if (pending.length) failures.push('Missing close sprites for ' + pending.map(i => i === recruits.length ? 'keep' : 'recruit ' + i).join(', '))
const settled = performance.now() + 200
inspectRecruits(recruits, settled)
const together = subjects.map(sampleClose)
// Compare the overflowing scene against two views that each fit a single batch.
const perBatch = closeBatch - 1
// Compare the Judge first. Its 4× page alone exceeds the idle texture budget
// and is evicted as soon as a view leaves it out.
for (const [step, start] of [recruits.length - perBatch, 0].entries()) {
  const subset = recruits.slice(start, start + perBatch)
  inspectRecruits(subset, settled + step + 1)
  for (const subject of [...subset, keepPosition]) {
    const i = subjects.indexOf(subject)
    if (sampleClose(subject).some((v, j) => v !== together[i][j])) failures.push('Wrong close sheet for sprite ' + i)
  }
}
if (inspectLayers(view.cx, view.cy + Math.round(citadel.y * projection) - 18, scene)?.subject.kind !== 'site') {
  failures.push('Could not pick the keep after the close sheet arrived')
}

const backdrop = new Array<Ground>(level.width * level.height / tile ** 2).fill(ground.grass)
backdrop[cellAt(level, -126, -90)] = ground.mountain
backdrop[cellAt(level, -150, 114)] = ground.tree
await show({ ...level, terrain: { cells: backdrop, trail: [] } })

samples.push(-126, -102, 0, 0, -1, troop.infantry, -153, 100, 0, 0, -1, troop.archer, -119, 124, 0, 0, -1, troop.infantry)
const demo: GameSnapshot = {
  ...start, ...shots, count: samples.length / stride, data: new Float32Array(samples),
  guards: [{ ...start.guards[0], x: 0, y: 78 }], arrows: [flaming],
  deaths: new Float64Array([124, 92, 0, -4, 1]),
  effects: [{ x: -119, y: 124, tick: -2, kind: 'shieldWall' }],
}
scene.draw(view, demo, demo, 1, 0)
const error = gl.getError()
if (error) failures.push(`WebGL error ${error}`)
result.textContent = failures.length ? failures.join(' • ') : 'All scenery visibility and shadow checks passed.'
if (failures.length) throw new Error(result.textContent)
