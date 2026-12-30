import assert from 'node:assert/strict'
import test from 'node:test'
import { Canvas, Path2D } from '@napi-rs/canvas'
import { territoryPath } from '../src/rendering/territory.ts'
import { projection } from '../src/world-core.ts'

test('the map joins neighboring captures and outlines distant holdings separately', () => {
  const sites = [
    { id: 0, x: 0, y: 0 },
    { id: 1, x: -1152, y: 48 },
    { id: 2, x: 0, y: 1100 },
    { id: 3, x: 0, y: 6400 },
  ]
  const owned = new Set()
  assert.equal(territoryPath(sites, owned), '')
  for (const id of [0, 1, 3]) owned.add(id)
  const border = territoryPath(sites, owned)
  assert.deepEqual(border.match(/[MZ]/g), ['M', 'Z', 'M', 'Z'])
  const path = new Path2D(border)
  const ctx = new Canvas(1, 1).getContext('2d')
  for (const { id, x, y } of sites) {
    assert.equal(ctx.isPointInPath(path, x, y * projection, 'evenodd'), owned.has(id))
  }
})
