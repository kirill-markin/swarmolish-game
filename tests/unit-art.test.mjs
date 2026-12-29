import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Canvas, loadImage } from '@napi-rs/canvas'
import { unitArt } from '../src/content/units.ts'
import { closeScale, unitFrame, unitFrames, unitViews } from '../src/rendering/unit-sheet.ts'
import { drawMacroUnit, macroPose } from '../src/rendering/macro-unit.ts'

const asset = name => new URL('../src/generated/' + name, import.meta.url)
const json = async name => JSON.parse(await readFile(asset(name), 'utf8'))
const image = async name => loadImage(await readFile(asset(name)))
const start = { elapsedMs: 0, reducedMotion: false, running: false }

async function load(race, art) {
  const base = race + '-' + art + '-macro'
  return { race, art, layout: await json(base + '.json'), image: await image(base + '.webp') }
}

test('whole figures stay registered to the packed body across turns, steps, strikes and rests', async () => {
  for (const race of ['humans', 'demons']) for (const art of unitArt) {
    const page = await load(race, art)
    const close = await json(race + '-' + art + '-close.json')
    for (let i = 0; i < unitFrames * unitViews; i++) {
      const direction = i % unitViews * 2, frame = Math.floor(i / unitViews)
      const pose = macroPose(page, direction, frame, start)
      const { study: s, a, c, d, x, y } = pose
      const tile = unitFrame(art, direction, frame)
      const scale = 160 / page.layout.side
      const xs = [s.left, s.left + s.width].map(v => (x + tile.left + a * v * scale) * closeScale)
      const ys = [s.top, s.top + s.height].map(v => (y + tile.feet + d * v * scale) * closeScale)
      const [l,t,r,b] = close.slice(i * 6 + 2, i * 6 + 6)
      const tolerance = 3 + Math.abs(c) * 160 * closeScale
      const label = race + ' ' + art + ' ' + direction + '/' + frame
      assert.ok(Math.abs(Math.min(...xs) - l) <= tolerance && Math.abs(Math.max(...xs) - r) <= tolerance, label)
      assert.ok(Math.abs(ys[0] - t) <= 3 && Math.abs(ys[1] - b) <= 3, label)
      assert.ok(Object.values(pose.landmarks).every(p => Number.isFinite(p.x + p.y)), label)
      if (direction === 4 && frame < 4) {
        const { eye, otherEye, mount, otherMount, horn, otherHorn } = pose.landmarks
        if (race === 'demons' && art === 'worker') assert.ok(otherEye.visible && otherHorn.visible, label)
        if (race === 'humans' && (art === 'fast' || art === 'veteranGuard')) assert.ok(otherEye.visible && otherMount.visible, label)
        if (otherEye.visible) assert.ok(eye.x < otherEye.x, label)
        if (otherMount.visible) assert.ok(mount.x < otherMount.x, label)
        if (otherHorn.visible) assert.ok(horn.x < otherHorn.x, label)
      }
      assert.ok(s.u + s.width <= page.image.width && s.v + s.height <= page.image.height, label)
    }
  }
})

test('the Bridge Warden keeps the far-eye lock through both mirrored passing steps', async () => {
  const page = await load('humans', 'infantryVeteran')
  for (const direction of [0, 8]) for (let frame = 0; frame < 4; frame++) {
    const elapsedMs = Math.ceil(frame * 1000 / page.layout.fps)
    const pose = macroPose(page, direction, 0, { ...start, elapsedMs, running: true })
    const { eye, otherEye } = pose.landmarks
    assert.equal(pose.frame, frame)
    assert.ok(eye.visible)
    assert.equal(otherEye.visible, frame % 2 === 1)
    assert.ok(direction === 0 ? otherEye.x > eye.x : otherEye.x < eye.x)
    assert.ok(otherEye.y < eye.y)
  }
  const guard = await load('humans', 'veteranGuard')
  const { mount, otherMount } = macroPose(guard, 4, 6, start).landmarks
  assert.ok(!mount.visible && !otherMount.visible && mount.x < otherMount.x)
})

test('reclining eyes stay closed as focused detail arrives, including with reduced motion', async () => {
  const gaze = await image('gaze-macro.webp')
  const ctx = new Canvas(32, 32).getContext('2d')
  for (const [race, art, part] of [['humans', 'fast', 'mount'], ['demons', 'legendary', 'eye']]) {
    const page = await load(race, art)
    for (const reducedMotion of [false, true]) {
      const clock = { ...start, elapsedMs: 982, reducedMotion }
      assert.equal(macroPose(page, 2, 8, clock).lid, 0)
      assert.equal(macroPose(page, 2, 12, clock).lid, 4)
      for (const direction of [2, 14]) {
        const pose = macroPose(page, direction, 13, clock)
        const target = pose.landmarks[part]
        assert.ok(target.visible)
        assert.equal(pose.lid, 4)
        const camera = { x: target.x - 16 / 128, y: target.y - 16 / 128, zoom: 128 }
        function center(layer) {
          ctx.clearRect(0, 0, 32, 32)
          drawMacroUnit(ctx, pose, { x: 0, y: 0 }, camera, layer)
          return ctx.getImageData(16, 16, 1, 1).data
        }
        assert.deepEqual(center(), center(gaze))
        if (art === 'legendary' && direction === 2 && !reducedMotion) {
          const view = new Canvas(1440, 900).getContext('2d')
          const zoom = 2048
          drawMacroUnit(view, pose, { x: 0, y: 0 }, { x: target.x - 720 / zoom, y: target.y - 450 / zoom, zoom }, gaze)
          const { data } = view.getImageData(0, 0, 1440, 900)
          const crest = center(gaze)[0]
          assert.ok(data.some((r, i) => i % 4 === 0 && r > crest + 15))
          assert.ok(data.some((r, i) => i % 4 === 0 && r < crest - 15))
        }
      }
    }
  }
})

test('eye lock follows the Imp through a stride and blink, reduced motion holds the captured pose', async () => {
  const page = await load('demons', 'worker')
  const gaze = await image('gaze-macro.webp')
  const ctx = new Canvas(512, 320).getContext('2d')
  function render(clock) {
    const pose = macroPose(page, 2, 0, clock)
    const eye = pose.landmarks.eye
    ctx.clearRect(0, 0, 512, 320)
    drawMacroUnit(ctx, pose, { x: 0, y: 0 }, { x: eye.x - 256 / 2048, y: eye.y - 160 / 2048, zoom: 2048 }, gaze)
    return ctx.getImageData(0, 0, 512, 320).data
  }
  const open = render(start)
  const stride = { ...start, elapsedMs: 150, running: true }
  assert.equal(macroPose(page, 2, 0, stride).frame, 1)
  assert.deepEqual(render(stride), open)
  assert.notDeepEqual(render({ ...stride, elapsedMs: 3205 }), open)
  assert.deepEqual(render({ ...stride, elapsedMs: 3205, reducedMotion: true }), open)
  assert.equal(macroPose(page, 2, 0, { ...stride, running: false }).frame, 0)
  const recovery = macroPose(page, 2, 0, { ...start, elapsedMs: 982 })
  assert.equal(recovery.frame, 0)
  assert.ok(recovery.lift > 0)
  assert.notDeepEqual(render({ ...start, elapsedMs: 3205 }), open)
  assert.ok(recovery.study.ornaments.length)
  assert.ok(!('claw' in recovery.landmarks))
  assert.equal(macroPose(page, 2, 11, stride).frame, 11)
})

test('mounted strides and the standing Maw replace the original sockets within the face', async () => {
  // Fixed source windows include the cheeks, helmet rim and the misplaced duplicate locations.
  for (const [race, art, column, sockets] of [
    ['humans', 'fast', 12, [[78,48],[86,48]]],
    ['humans', 'veteranGuard', 12, [[77,48],[84,48]]],
    ['demons', 'legendary', 26, [[125,88]]],
  ]) {
    const { image, layout } = await load(race, art)
    const s = layout.drawings[column], k = layout.side / 160
    const ctx = new Canvas(800, 800).getContext('2d')
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(image, s.u, s.v, s.width, s.height, 5 * s.left / k, 5 * s.top / k, 5 * s.width / k, 5 * s.height / k)
    for (const [x,y] of sockets) {
      const area = ctx.getImageData(5 * x - 10, 5 * y - 50, 20, 100)
      const { data } = area
      function count(top, bottom, match) {
        let n = 0
        const stride = area.width * 4 * 5
        for (let i = (top + 10) * stride; i < (bottom + 10) * stride; i += 4) {
          if (match(data[i], data[i+1], data[i+2])) n++
        }
        return n
      }
      if (race === 'humans') {
        const pupil = (r,g,b) => r < 90 && g < 65 && b < 100
        assert.ok(count(-1, 1, pupil) > 40, art)
        assert.ok(count(2, 3, pupil) < 10, art)
        assert.ok(count(3, 6, (r,g,b) => b > r || b > 130 && g < 100) < 15, art)
      } else {
        const glow = (r,g,b) => r > 205 && g > 130 && b < 120
        assert.ok(count(-2, 3, glow) > 60)
        assert.equal(count(-10, -4, glow) + count(4, 9, glow), 0)
      }
    }
  }
})

test('rear features and illuminated slots stay under a 2048× lock at full breath', async () => {
  const gaze = await image('gaze-macro.webp')
  const ctx = new Canvas(512, 320).getContext('2d')
  for (const [race, art, direction, frame, part] of [
    ['demons','worker',12,0,'horn'], ['demons','worker',12,3,'otherHorn'],
    ['humans','fast',14,0,'mount'], ['humans','veteranGuard',14,8,'mount'],
    ['humans','eliteGuard',2,0,'eye'], ['demons','infantryElite',2,0,'eye'],
  ]) {
    const page = await load(race, art)
    const pose = macroPose(page, direction, frame, { ...start, elapsedMs: 982 })
    const { landmarks } = pose
    const target = landmarks[part]
    assert.ok(target.visible)
    if (part !== 'eye') assert.equal(landmarks.eye.visible, false)
    ctx.clearRect(0, 0, 512, 320)
    const camera = { x: target.x - 256 / 2048, y: target.y - 160 / 2048, zoom: 2048 }
    drawMacroUnit(ctx, pose, { x: 0, y: 0 }, camera, gaze)
    const [r,g,b,a] = ctx.getImageData(256,160,1,1).data
    assert.equal(a, 255)
    if (part === 'eye') assert.ok(g > 240 && (race === 'humans' ? b : r) > 240)
    else if (part === 'mount') assert.ok(r < 60 && g < 40 && b < 65)
    else assert.ok(r > 200 && g > 125)
  }
})

test('inspection follows the tail through reflection and occlusion without painting outside the cutout', async () => {
  const page = await load('demons', 'worker')
  const gaze = await image('gaze-macro.webp')
  const ctx = new Canvas(768, 480).getContext('2d')
  const clock = { ...start, elapsedMs: 982 }
  const right = macroPose(page, 2, 0, clock)
  const left = macroPose(page, 6, 0, clock)
  assert.ok(right.landmarks.tail.visible && left.landmarks.tail.visible)
  assert.equal(right.landmarks.tail.x, -left.landmarks.tail.x)
  assert.equal(right.landmarks.tail.y, left.landmarks.tail.y)
  for (const pose of [right, left]) {
    const { x, y } = pose.landmarks.tail
    const camera = { x: x - 1, y: y - 240 / 384, zoom: 384 }
    function render(layer) {
      ctx.clearRect(0, 0, 768, 480)
      drawMacroUnit(ctx, pose, { x: 0, y: 0 }, camera, layer)
      return new Uint32Array(ctx.getImageData(0, 0, 768, 480).data.buffer)
    }
    const body = render(), detailed = render(gaze)
    assert.ok(body.some(pixel => !pixel))
    assert.ok(body.some((pixel, i) => pixel !== detailed[i]))
    assert.ok(body.every((pixel, i) => pixel >>> 24 === detailed[i] >>> 24))
  }
  const flier = await load('demons', 'flier')
  for (const direction of [0, 8]) {
    const tails = [0, 1, 2, 3].map(frame => macroPose(flier, direction, frame, start).landmarks.tail)
    assert.deepEqual(tails.map(t => t.visible), [true, true, true, false])
    assert.ok(Math.hypot(tails[3].x - tails[1].x, tails[3].y - tails[1].y) < 1)
  }
  const hound = await load('demons', 'fast')
  const passing = macroPose(hound, 4, 0, start).landmarks.tail
  assert.ok(passing.visible)
  for (const step of [1, 3]) {
    const { tail, head, eye } = macroPose(hound, 4, step, start).landmarks
    assert.ok(!tail.visible)
    assert.ok(head.y < tail.y && tail.y < eye.y)
    assert.ok(Math.abs(tail.x - head.x) < 1)
  }
})

test('straight steps and standing keep the same paw and track the near leg through reflection', async () => {
  for (const art of ['fast', 'worker', 'flier', 'legendary']) {
    const page = await load('demons', art)
    for (const direction of [4, 12]) {
      const right = direction === 12 && (art === 'fast' || art === 'flier')
      for (const frame of [0, 1, 2, 3, 8]) {
        const running = frame < 4
        const elapsedMs = Math.ceil(frame * 1000 / page.layout.fps)
        const { paw, shoulder, leg } = macroPose(page, direction, running ? 0 : frame, { ...start, elapsedMs, running }).landmarks
        const label = art + ' ' + direction + '/' + frame
        assert.equal(paw.visible, !(art === 'flier' && direction === 12 && frame === 3), label)
        assert.ok(right ? paw.x > 0 : paw.x < 0, label)
        assert.ok(shoulder.x < 0 && leg.x < 0 && shoulder.y < leg.y, label)
        if (art === 'worker' && direction === 4) {
          assert.equal(shoulder.visible, frame === 1, label)
          assert.ok(leg.visible && leg.y < paw.y && Math.abs(leg.x - paw.x) < 1, label)
        }
      }
    }
  }
})
