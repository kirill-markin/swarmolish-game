import assert from 'node:assert/strict'
import test from 'node:test'
import { Canvas, Path2D } from '@napi-rs/canvas'
import { territoryPath, territoryPicker } from '../src/rendering/territory.ts'
import { projection } from '../src/world-core.ts'

test('the map joins neighboring captures and outlines distant holdings separately', () => {
  const sites = [
    { id: 0, x: 0, y: 0 },
    { id: 1, x: -1152, y: 48 },
    { id: 2, x: 0, y: 1100 },
    { id: 3, x: 0, y: 6400 },
  ]
  const owned = new Set()
  assert.deepEqual(territoryPath(sites, owned), { path: '' })
  for (const id of [0, 1, 3]) owned.add(id)
  const territory = territoryPath(sites, owned)
  assert.deepEqual(territory.path.match(/[MZ]/g), ['M', 'Z', 'M', 'Z'])
  const path = new Path2D(territory.path)
  const ctx = new Canvas(1, 1).getContext('2d')
  for (const { id, x, y } of sites) {
    assert.equal(ctx.isPointInPath(path, x, y * projection, 'evenodd'), owned.has(id))
  }
})

test('a spell targets the highlighted parcel on either side of an internal border', () => {
  const sites = [
    { id: 0, x: -12400, y: 1200 },
    { id: 1, x: -11200, y: 1200 },
    { id: 2, x: -10600, y: 2100 },
    { id: 3, x: 1200, y: 0 },
  ]
  const pick = territoryPicker(sites)
  const ctx = new Canvas(1, 1).getContext('2d')
  const outlines = sites.map(site => {
    const { path } = territoryPath(sites, new Set([site.id]))
    assert.equal(pick(site).path, path)
    return new Path2D(path)
  })
  for (let x = -13980; x < -10600; x += 31) {
    const point = { x, y: 1171 }
    const selected = pick(point)
    const inside = outlines.map(path => ctx.isPointInPath(path, x, point.y * projection, 'evenodd'))
    assert.equal(!!selected, inside.includes(true))
    if (selected) assert.ok(inside[selected.site.id])
  }
  assert.equal(pick({ x: -4000, y: 1200 }), undefined)
})
