import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { Canvas } from '@napi-rs/canvas'
import { biomeFor, biomeId, registerBiome } from '../src/content/biomes.ts'
import { ground, grounds } from '../src/content/ground.ts'
import { planWorld } from '../src/generation/world-network.ts'
import { generateLevel } from '../src/generation/level.ts'
import { field } from '../src/rendering/field.ts'
import { groundCenter, treeTile } from '../src/rendering/landscape-layout.ts'
import { sketch } from '../src/rendering/sketch.ts'
import { center, obstruction } from '../src/terrain.ts'
import { projection, radius } from '../src/world.ts'

globalThis.OffscreenCanvas = function (width, height) {
  const canvas = new Canvas(width, height)
  canvas.transferToImageBitmap = () => canvas
  return canvas
}

const digest = data => createHash('sha256').update(data).digest('hex')
const pixelDigest = canvas => digest(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data)

test('biome registration validates terrain roles before issuing an ID', () => {
  const profile = { ...biomeFor(biomeId.grassland), id: 401, heatAbove: .34 }
  for (const [role, id] of [
    ['lowland', ground.high], ['lowland', ground.slope], ['liquid', ground.grass],
    ['liquid', ground.tree], ['wooded', ground.grass], ['wooded', ground.water], ['wooded', 999],
  ]) {
    assert.throws(() => registerBiome({ ...profile, landscape: { ...profile.landscape, [role]: id } }),
      { name: 'RangeError', message: `Biome 401 uses incompatible ground ID ${id} for ${role}` })
    assert.throws(() => biomeFor(401), { name: 'RangeError', message: 'Unknown biome ID 401' })
  }
  assert.throws(() => biomeFor(ground.grass), { name: 'RangeError', message: 'Unknown biome ID 101' })
})

test('the existing biomes preserve seeded terrain and battlefield pixels', () => {
  // Captured at 78023517b002ea23aa1eea638d8265b43149003f with the same occupants in both battles.
  for (const [biome, layout, plain, painted, mountains] of [
    [biomeId.grassland, '6e42d06105035138e5764b5da122a68880a384bc22b29bede0b681ad210d6623',
      'd7d4adcb3b57a1b2f05faab45682fade4472e3e9431e0f9512546254a93e7401',
      '8a666296502ce2f2dc58e60f55d81ada11848f8352c0305b2698512aed7e3578',
      'f155571697f81cf1000e0422a2fad1412ccd5dd54e4b717dc2e6fb054d5c92c2'],
    [biomeId.inferno, '22c838d3e1e68b6fc550fda9332da5c6ea638c35ddc2fffafe871b50a1d2abbe',
      '7e5169142897992c66ae9ac2eca5fe0b2aafd4eeafedeae253cbe40ab2b6f158',
      '4aa520ec349b88a1ebeeea67e84b0dc0c2a0b1a2c10df6060ed71bf167bf4936',
      '8990b495271e9b5c35ae7576fb75c10a702157966d35d9b413b67ca9cec6f686'],
  ]) {
    const level = generateLevel(42, 10, { race: 'humans', biome })
    const cells = level.terrain.cells.map(cell => grounds[cell].sketch)
    assert.equal(digest(JSON.stringify({ ...level.terrain, cells })), layout)
    assert.equal(pixelDigest(sketch(level)), plain)
    const scenery = field(level)
    assert.equal(pixelDigest(scenery.canvas), painted)
    assert.equal(pixelDigest(scenery.mountains), mountains)
  }
})

test('a third biome changes settlement generation, placement and terrain painting through its profile', () => {
  const seed = 42
  const grassland = biomeFor(biomeId.grassland)
  const fixture = {
    ...grassland, id: 401, name: 'Flint Flats', heatAbove: .34,
    placeNames: { roots: ['Flint'], endings: ['bank'] },
    landscape: {
      ...grassland.landscape, wooded: ground.needle, landmarks: ['hill', 'channel', 'mountain', 'ravine'], groveCover: .92,
    },
    sketch: { ...grassland.sketch, liquid: 0x64b8db },
    battleArt: { field: 'cinders', relief: 'basalt', liquid: 'lava', obstacle: 'needle' },
    atlas: { surface: 'meadow', scenery: 'spire' },
  }
  const id = registerBiome(fixture)
  assert.equal(id, fixture.id)
  const world = planWorld(seed)
  const site = world.sites.find(s => s.biome === id)
  assert.equal(site.race, grassland.occupant)
  assert.match(site.name, /Flintbank/)
  assert.equal(world.capital.biome, biomeId.grassland)
  const level = generateLevel(42, 5, site)
  const meadow = generateLevel(42, 5, { race: site.race, biome: biomeId.grassland })
  const needleCount = level.terrain.cells.filter(cell => cell === ground.needle).length
  assert.ok(needleCount > 0 && needleCount < meadow.terrain.cells.filter(cell => cell === ground.tree).length)
  assert.notDeepEqual(level.terrain.cells.map(cell => cell === ground.water), meadow.terrain.cells.map(cell => cell === ground.water))
  assert.deepEqual(level.terrain.trail, meadow.terrain.trail)
  const liquid = level.terrain.cells.indexOf(ground.water)
  assert.ok(liquid >= 0)
  const { x, y } = center(level, liquid)
  assert.equal(obstruction(level, x, y, radius), ground.water)

  const { cx, cy } = groundCenter(level)
  const px = cx + x, py = Math.round(cy + y * projection)
  const brush = sketch(level).getContext('2d')
  assert.deepEqual([...brush.getImageData(px, py, 1, 1).data], [0x64, 0xb8, 0xdb, 255])
  const painted = field(level)
  const [red, , blue] = painted.canvas.getContext('2d').getImageData(px, py, 1, 1).data
  assert.ok(red > blue)
  assert.ok(painted.landmarks.some(obstacle => obstacle.v === treeTile.height))
  assert.ok(painted.mountains)
})
