import assert from 'node:assert/strict'
import test from 'node:test'
import { Canvas } from '@napi-rs/canvas'
import { unit, unitFor, wallAttack } from '../src/content/units.ts'
import { inspectField } from '../src/input/inspect-field.ts'
import { hut, watchtower } from '../src/rendering/village.ts'

const margin = 128

test('field picking follows painted roofs and leaves the transparent ground beside the hut clear', () => {
  globalThis.OffscreenCanvas = Canvas
  const scenery = new Canvas(288, 152).getContext('2d')
  scenery.drawImage(hut('wood'), 0, 0)
  scenery.drawImage(watchtower('stone'), 144, 0)
  const frame = {
    instances: new Float32Array([
      28, 15, 0, 0, 144, 152, 138, 0,
      168, 15, 144, 0, 144, 152, 138, 0,
    ]),
    terrainStart: 0, sceneryStart: 0, siteStart: 0, actorStart: 16,
    staged: new Float32Array(), rows: new Int32Array(400).fill(-1), links: new Int32Array(),
    actorTargets: new Int32Array(), siteTargets: Int32Array.of(0, 1),
  }
  const opaque = (u, v) => scenery.getImageData(u, v, 1, 1).data[3] !== 0
  assert.equal(inspectField(74, 83, frame, margin, opaque), undefined)
  assert.deepEqual(inspectField(100, 105, frame, margin, opaque), { kind: 'site', index: 0 })
  assert.deepEqual(inspectField(218, 57, frame, margin, opaque), { kind: 'site', index: 1 })
  assert.deepEqual(inspectField(240, 26, frame, margin, opaque), { kind: 'site', index: 1 })
})

test('field picking uses the renderer’s actor order and samples through a nearer sprite’s transparent pixels', () => {
  const sprite = new Canvas(8, 3).getContext('2d')
  sprite.fillRect(0, 0, 3, 3)
  sprite.fillRect(5, 0, 2, 3)
  const opaque = (u, v) => sprite.getImageData(u, v, 1, 1).data[3] !== 0
  const rows = new Int32Array(400).fill(-1)
  rows[margin + 30] = 1
  const frame = {
    instances: new Float32Array(),
    terrainStart: 0, sceneryStart: 0, siteStart: 0, actorStart: 0,
    staged: new Float32Array([
      19, 20, 0, 0, 3, 3, 30, 0,
      19, 20, 4, 0, 3, 3, 30, 1,
    ]),
    rows, links: Int32Array.of(-1, 0),
    actorTargets: Int32Array.of(-1, unit.worker + 1), siteTargets: new Int32Array(),
  }
  assert.deepEqual(inspectField(19, 21, frame, margin, opaque), { kind: 'defender', index: 0 })
  assert.deepEqual(inspectField(20, 21, frame, margin, opaque), { kind: 'tool', tool: unit.worker })
  rows[margin + 31] = 0
  frame.links[1] = -1
  frame.staged[6] = 31
  assert.deepEqual(inspectField(20, 21, frame, margin, opaque), { kind: 'defender', index: 0 })
})

test('wall attacks are available to ground single strikes and absent for Squire sweeps and Hookwing', () => {
  assert.ok(wallAttack(unitFor('humans', unit.engineer)))
  assert.equal(wallAttack(unitFor('humans', unit.greatsword)), undefined)
  assert.equal(wallAttack(unitFor('demons', unit.flier)), undefined)
})
