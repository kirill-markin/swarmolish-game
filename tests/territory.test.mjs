import assert from 'node:assert/strict'
import test from 'node:test'
import { Canvas, Path2D } from '@napi-rs/canvas'
import { territoryPath, territoryPicker } from '../src/rendering/territory.ts'
import { projection } from '../src/world-core.ts'
import { campaignSites } from '../src/generation/campaign.ts'
import { settlement } from '../src/generation/settlement-size.ts'
import { worldGrid } from '../src/generation/world-grid.ts'
import { createStrays } from '../src/rendering/strays.ts'
import { unit } from '../src/content/units.ts'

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

test('a remote ward shares the guardian, spell target and map border of its city', () => {
  const capital = { id: 0, x: -2100, y: 0, ...settlement('Farmstead') }
  const neighbor = { id: 1, x: 2900, y: 0, ...settlement('Town') }
  const city = { id: 2, x: 0, y: 0, ...settlement('Metropolis'), wards: [{ x: 1776, y: 0, radius: 400 }] }
  const sites = [capital, neighbor, city]
  const { guardianParcel } = campaignSites({ capital, sites, roads: [], crossings: [] })
  const parcel = guardianParcel(city)
  const pick = territoryPicker(sites)
  const { path, edges } = territoryPath(sites, new Set([city.id]))
  assert.deepEqual(parcel.edges, edges)
  const ctx = new Canvas(1, 1).getContext('2d')
  const border = new Path2D(path)
  for (const [x, owner] of [[-1550, city], [2112, city], [2680, neighbor]]) {
    assert.equal(pick({ x, y: 0 }).site.id, owner.id)
    assert.equal(ctx.isPointInPath(border, x, 0, 'evenodd'), owner === city)
    const strays = createStrays(assert.fail, assert.fail, assert.fail, assert.fail, worldGrid(18, 10))
    strays.equip(unit.worker)
    strays.restore(Float64Array.of(x, 0, unit.worker, x, 0, 0))
    assert.equal(strays.occupies(city, parcel), owner === city)
  }
})
