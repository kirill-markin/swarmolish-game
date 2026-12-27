import { bombard } from '../content/bombard.ts'
import { abilities } from '../progression.ts'
import { reach, shellX, towerFrames, towerY } from './bombard.ts'
import { archerY, arrowSize, arrowY, bowFrame } from './archer.ts'
import { archer, faction, infantry, troop, type Faction, type Guard } from '../content/creatures.ts'
import { deathStride, deathTicks, isVictory, projection, stepMs, stride, vanishTicks, type GameSnapshot, type Level, type Point, type View } from '../world.ts'
import { castleY, directions, infantryAttackFrame, movementFrame, tile } from './troop.ts'
import { atlas, bar, collapseTiles, flame, guardBar, passOffset } from './soldier.ts'
import { armor, guardFrame } from './guard.ts'
import { deathFrames, guardDeath, infantryDeath, ring, ringFrame, ringRow } from './effects.ts'
import { gateHeight, gateY, rubble, sideBase, wallBase, wallTile, wallY } from './rampart.ts'
import { castX, castY } from './lighting.ts'
import { shade, type Shadow } from './shadows.ts'
import { vanishFrames, vanishRow } from './vanish.ts'
import { field } from './field.ts'

type Site = Point & { tower: boolean, index: number, maxHp: number, barTop: number }
type Defender = Point & { creature: Guard, barTop: number }

function clearBar(x: number, top: number, other: Site | Defender, meter: typeof bar) {
  if (Math.abs(x - other.x) >= (meter.width + guardBar.width) / 2 + 6) return top
  if (top >= other.barTop + meter.height + 7 || top + guardBar.height + 7 <= other.barTop) return top
  return other.barTop - guardBar.height - 8
}

function direction(angle: number) {
  return (Math.round(angle * directions / (2 * Math.PI)) + directions) % directions
}

const vertex = `#version 300 es
layout(location=0) in vec2 position;
layout(location=1) in vec2 source;
layout(location=2) in vec2 size;
layout(location=3) in vec2 depthAndTeam;
uniform vec2 viewport;
uniform vec2 sheet;
out vec2 uv;
flat out float team;
void main(){
  team = depthAndTeam.y;
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  uv = (source + corner * size) / sheet;
  vec2 pixel = position + corner * size;
  float depth = clamp(1. - 2. * depthAndTeam.x / viewport.y, -1., 1.);
  vec2 p = pixel / viewport;
  gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., depth, 1.);
}`

const fragment = `#version 300 es
precision highp float;
in vec2 uv;
flat in highp float team;
uniform sampler2D sprites;
uniform bool obscured;
out vec4 color;
void main(){
  color = texture(sprites, uv);
  if (color.a == 0.) discard;
  if (obscured) {
    vec3 tint = team == 0. ? vec3(.24, .93, 1.) : vec3(1., .42, .22);
    color.rgb = mix(color.rgb, tint * color.a, .42);
    color *= .52;
  }
}`

function programFor(gl: WebGL2RenderingContext) {
  const program = gl.createProgram()
  for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)
    if (!shader) throw new Error('Cannot create a WebGL shader')
    gl.shaderSource(shader, code)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader compilation failed')
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Shader linking failed')
  return program
}

export function createScene(canvas: HTMLCanvasElement, ground: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { antialias: false, depth: true })
  const terrain = ground.getContext('2d')
  if (!context || !terrain) throw new Error('Swarmolish requires WebGL 2 and Canvas 2D')
  const gl = context, background = terrain
  const program = programFor(gl)
  gl.useProgram(program)
  const obscured = gl.getUniformLocation(program, 'obscured')
  const sheet = atlas()
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.uniform2f(gl.getUniformLocation(program, 'sheet'), sheet.width, sheet.height)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribDivisor(i, 1)
  }

  let fort: Level['fort']
  let sections: Point[] = []
  let gate: Point | undefined
  const breaches: number[] = []
  let sites: Site[] = []
  let towers: Site[] = []
  let defenders: Defender[] = []
  let victoryAt: number | undefined
  let minimumFill = 1
  let sessionId: number | undefined
  const fallen: number[] = []
  let rows = new Int32Array(0)
  let links = new Int32Array(0)
  let instances = new Float32Array(0)
  let used = 0, shadowStart = 0
  function batch(start: number, end: number) {
    if (start === end) return
    for (let i = 0; i < 4; i++) {
      gl.vertexAttribPointer(i, 2, gl.FLOAT, false, 32, (start - shadowStart) * 4 + i * 8)
    }
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, (end - start) / 8)
  }

  function write(offset: number, x: number, y: number, u: number, v: number, w: number, h: number, feet: number, team: Faction) {
    instances[offset++] = x
    instances[offset++] = y
    instances[offset++] = u
    instances[offset++] = v
    instances[offset++] = w
    instances[offset++] = h
    instances[offset++] = feet
    instances[offset++] = team
    return offset
  }

  function sprite(x: number, y: number, u: number, v: number, w: number, h: number, feet?: number, team?: Faction) {
    used = write(used, x, y, u, v, w, h, feet ?? 0, team ?? faction.player)
  }

  function cast(x: number, y: number, { u, v, width, height, left, top }: Shadow) {
    shadowStart -= 8
    write(shadowStart, x - left, y - top, u, v, width, height, 0, faction.player)
  }

  function health(x: number, top: number, hp: number, maxHp: number, meter: typeof bar) {
    const { width, height, u, v } = meter
    const left = x - width / 2
    const fill = Math.min(width, Math.max(minimumFill, Math.round(hp * width / maxHp)))
    sprite(left - 3, top, u, v, width + 6, height + 6)
    sprite(left, top + 3, u, v + height + 6, fill, height)
  }

  function drawHealth({ guards, hp }: GameSnapshot) {
    for (const { x, barTop, index, maxHp, tower } of sites) {
      if (hp[index] > 0) health(x, barTop, hp[index], maxHp, tower ? guardBar : bar)
    }
    for (let i = 0; i < guards.length; i++) {
      if (guards[i].hp === 0) continue
      const { x, y, creature } = defenders[i]
      let top = y - creature.appearance.height - 16
      // Lift each bar above any already placed bars, including stacked neighbors.
      let previous: number
      do {
        previous = top
        for (const site of sites) {
          if (hp[site.index] > 0) top = clearBar(x, top, site, site.tower ? guardBar : bar)
        }
        for (let j = 0; j < i; j++) {
          if (guards[j].hp > 0) top = clearBar(x, top, defenders[j], guardBar)
        }
      } while (top < previous)
      defenders[i].barTop = top
      health(x, top, guards[i].hp, creature.body.maxHp, guardBar)
    }
  }

  function resize(view: View, level: Level): void {
    // Keep the last point of health visible when the map is scaled down.
    minimumFill = Math.min(bar.width, Math.ceil(view.w / Math.max(1, canvas.clientWidth)))
    sites = [...level.buildings, ...level.towers].map(({ x, y, maxHp }, index) => {
      const row = Math.round(view.cy + y * projection)
      const tower = index >= level.buildings.length
      return { x: Math.round(view.cx + x), y: row, barTop: row - (tower ? 72 : 115) - 16, maxHp, index, tower }
    })
    towers = sites.slice(level.buildings.length)
    defenders = level.guards.map(({ creature }) => ({ x: 0, y: 0, creature, barTop: 0 }))
    canvas.width = ground.width = view.w
    canvas.height = ground.height = view.h
    fort = level.fort
    const project = ({ x, y }: Point) => ({ x: Math.round(view.cx + x), y: Math.round(view.cy + y * projection) })
    sections = fort?.walls.map(project) ?? []
    gate = fort && project(fort.gate)
    background.drawImage(field(view, sites, level.seed, gate, fort && sites[fort.keep]), 0, 0)
    rows = new Int32Array(view.h + 64)
    gl.viewport(0, 0, view.w, view.h)
    gl.uniform2f(gl.getUniformLocation(program, 'viewport'), view.w, view.h)
  }

  function draw(view: View, old: GameSnapshot, now: GameSnapshot, alpha: number, time: number) {
    const { data, count, hp, guards, deaths, erasures } = now
    const victory = isVictory(now)
    if (sessionId !== now.sessionId) {
      sessionId = now.sessionId
      fallen.length = breaches.length = 0
      victoryAt = undefined
    }
    if (victory) victoryAt ??= time
    const extraTicks = victoryAt === undefined ? 0 : (time - victoryAt) / stepMs
    const firstDeath = count + guards.length
    const firstErasure = firstDeath + deaths.length / deathStride
    const total = firstErasure + erasures.length
    if (links.length < total) links = new Int32Array(2 * total)
    // Shadows grow backward from the scenery batch, sharing positions without a second traversal.
    const scenery = (total + sites.length + sections.length + 1 + now.arrows.length + now.shells.length) * 8
    const capacity = scenery + (2 * count + erasures.length + now.arrows.length + 2 * now.shells.length + 2 * deaths.length / deathStride
      + 4 * sites.length + 4 * guards.length + (count ? 0 : towers.length) + 3 * sections.length + 2) * 8
    if (instances.length < capacity) instances = new Float32Array(2 * capacity)
    const sameSession = old.sessionId === now.sessionId
    const shared = sameSession && old.rosterRevision === now.rosterRevision ? old.count * stride : 0
    const position = (i: number, axis: 0 | 1) => {
      const current = data[i + axis]
      if (data[i + 4] < -1) {
        const age = now.tick + data[i + 4] + 1 + alpha + extraTicks
        return current + passOffset(data[i + 2], data[i + 3], age, axis)
      }
      return i >= shared ? current : old.data[i + axis] + (current - old.data[i + axis]) * alpha
    }
    // Bucket feet by screen row. Guard indices stay stable even when the infantry compact.
    rows.fill(-1)
    function bucket(n: number, y: number) {
      const row = y + 32
      if (row < 0 || row >= rows.length) return
      links[n] = rows[row]
      rows[row] = n
    }
    for (let n = 0; n < count; n++) {
      bucket(n, Math.round(view.cy + position(n * stride, 1) * projection))
    }
    for (let i = 0; i < guards.length; i++) {
      const current = guards[i]
      if (current.hp === 0) continue
      const prev = sameSession && current.attackTick < 0 ? old.guards[i] : current
      const defender = defenders[i]
      defender.x = Math.round(view.cx + prev.x + (current.x - prev.x) * alpha)
      defender.y = Math.round(view.cy + (prev.y + (current.y - prev.y) * alpha) * projection)
      bucket(count + i, defender.y)
    }
    // Recent deaths are a complete window, including on coalesced snapshots.
    for (let i = 0; i < deaths.length; i += deathStride) {
      if (now.tick - deaths[i + 3] + extraTicks >= deathTicks) continue
      bucket(firstDeath + i / deathStride, Math.round(view.cy + deaths[i + 1] * projection))
    }
    for (let i = 0; i < erasures.length; i++) {
      bucket(firstErasure + i, Math.round(view.cy + erasures[i].y * projection))
    }
    shadowStart = scenery
    used = scenery
    if (!count) {
      for (const { x, y, index } of towers) {
        if (hp[index]) sprite(x - reach.size / 2, y - reach.size / 2, reach.u, towerY, reach.size, reach.size)
      }
    }
    for (const { x, y, index, tower } of sites) {
      if (hp[index]) {
        cast(x, y, tower ? shade.tower : shade.keep)
        continue
      }
      const elapsed = time - (fallen[index] ??= time)
      if (tower) {
        const frame = Math.min(towerFrames - 1, 1 + Math.floor(elapsed / 90))
        sprite(x - 72, y - 115, frame * 144, towerY, 144, 152)
      } else {
        const { u, v } = collapseTiles[Math.min(collapseTiles.length - 1, Math.floor(elapsed / 75))]
        sprite(x - 72, y - 115, u, v, 144, 152)
      }
    }
    if (fort && gate) {
      // The path markers below the gate are painted on the ground.
      if (hp[fort.keep]) sprite(gate.x - 32, gate.y + wallBase, 0, gateY + gateHeight, wallTile, wallTile - gateHeight)
      for (let i = 0; i < sections.length; i++) {
        const { x, y } = sections[i]
        const life = now.wallHp[i]
        const frame = life ? Math.floor(3 * (1 - life / fort.maxHp))
          : Math.min(rubble, 3 + Math.floor((time - (breaches[i] ??= time)) / 90))
        const vertical = fort.walls[i].vertical
        if (life) cast(x, y, vertical ? shade.side : shade.wall)
        const v = wallY + Number(vertical) * wallTile
        sprite(x - 32, y - 40, wallTile * frame, v, wallTile, wallTile, life ? y + (vertical ? sideBase : wallBase) : 0)
      }
      if (hp[fort.keep]) {
        cast(gate.x, gate.y, shade.gate)
        sprite(gate.x - 32, gate.y - 40, 0, gateY, wallTile, gateHeight, gate.y + wallBase)
      }
    }
    for (const { x, y, index, tower } of sites) {
      if (hp[index]) sprite(x - 72, y - 115, 0, tower ? towerY : castleY, 144, 152, y + 8)
    }
    const actors = used
    for (let row = 0; row < rows.length; row++) {
      const y = row - 32
      for (let n = rows[row]; n !== -1; n = links[n]) {
        if (n >= firstErasure) {
          const effect = erasures[n - firstErasure]
          const age = now.tick - effect.tick + alpha + extraTicks
          if (age >= vanishTicks) continue
          const frame = Math.floor(age * vanishFrames / vanishTicks)
          const u = sheet.width - (directions - direction(effect.facing)) * tile
          const x = Math.round(view.cx + effect.x)
          if (frame < shade.vanish.length) cast(x, y, shade.vanish[frame])
          sprite(x - 16, y - 23, u, vanishRow(frame, effect.kind), tile, tile, y)
          continue
        }
        if (n >= firstDeath) {
          const i = (n - firstDeath) * deathStride
          const age = now.tick - deaths[i + 3] + extraTicks
          const frame = Math.floor(age * deathFrames / deathTicks)
          const enemy = deaths[i + 2] === faction.enemy
          const { v, width, height, feet } = enemy ? guardDeath : infantryDeath
          const x = Math.round(view.cx + deaths[i])
          cast(x, y, (enemy ? shade.fallenGuard : shade.fallenTroop)[frame])
          sprite(x - width / 2, y - feet, frame * width, v, width, height, y, deaths[i + 2] as Faction)
          continue
        }
        if (n >= count) {
          const index = n - count
          const { x, creature } = defenders[index]
          const state = guards[index]
          const frame = guardFrame(state, creature.attacks[0], now.tick + index * 7)
          cast(x, y, shade.guard)
          sprite(x - armor.width / 2, y - armor.feet, armor.u + direction(state.facing) * armor.width,
            frame * armor.height, armor.width, armor.height, y, faction.enemy)
          continue
        }
        const i = n * stride
        const x = Math.round(view.cx + position(i, 0))
        if (x < -16 || x > view.w + 16) continue
        const dir = direction(data[i + 2])
        const ranged = data[i + 5] === troop.archer
        const swing = data[i + 4]
        const frame = swing < -1 ? now.tick % 4 : swing < 0 ? movementFrame(data[i], data[i + 1], data[i + 3], now.tick)
          : ranged ? bowFrame(swing) : infantryAttackFrame(swing)
        const v = (ranged ? archerY : 0) + (victory ? 0 : frame * tile)
        cast(x, y, shade.troop)
        sprite(x - 16, y - 23, dir * tile, v, tile, tile, y)
      }
    }
    // Show impacts above the helmets even when the front rank is packed.
    for (let i = 0; !victory && i < count * stride; i += stride) {
      if (data[i + 5] === troop.archer) continue
      const age = data[i + 4] - infantry.attacks[0].impactTick
      if (age < 0 || age > 4) continue
      const angle = data[i + 2]
      const x = view.cx + Math.round(position(i, 0) + Math.cos(angle) * 9)
      const feet = view.cy + position(i, 1) * projection
      const y = Math.round(feet + Math.sin(angle) * 9 * projection) - 13
      sprite(x - 8, y - 8 - age, 144 + age * 16, castleY, 16, 16, Math.round(feet))
    }
    for (const shot of now.arrows) {
      if (victory) break
      const t = 1 - (shot.impact - now.tick - alpha) / archer.attacks[0].flightTicks
      const dx = shot.toX - shot.x, dy = (shot.toY - shot.y) * projection
      const arc = Math.min(60, Math.hypot(dx, dy))
      const x = view.cx + shot.x + dx * t
      const groundY = view.cy + shot.y * projection + dy * t
      const height = 9 + arc * t * (1 - t)
      cast(Math.round(x) + castX(height), Math.round(groundY) + castY(height), shade.arrows[direction(Math.atan2(dy, dx))])
      const dir = direction(Math.atan2(dy + arc * (2 * t - 1), dx))
      sprite(Math.round(x) - 8, Math.round(groundY - height) - 8, dir * arrowSize, arrowY, arrowSize, arrowSize, groundY)
    }
    for (const shot of now.shells) {
      if (victory) break
      const origin = towers[shot.tower]
      const x = Math.round(view.cx + shot.x), y = Math.round(view.cy + shot.y * projection)
      const age = now.tick - shot.impact
      if (age >= 0) continue
      const t = 1 + (age + alpha) / bombard.flightTicks
      const px = origin.x + (x - origin.x) * t
      const groundY = origin.y + (y - origin.y) * t
      const height = (60 + 144 * t) * (1 - t)
      cast(Math.round(px) + castX(height), Math.round(groundY) + castY(height), shade.shell)
      sprite(Math.round(px) - 10, Math.round(groundY - height) - 10, shellX, towerY, 20, 20, groundY, faction.enemy)
    }
    const overlays = used
    for (const { x, y, index } of sites) {
      if (!hp[index] || !now.burning[index]) continue
      const frame = Math.floor(now.tick / 3) % 4
      sprite(x - 12, y - 59, flame.u + frame * flame.size, flame.v, flame.size, flame.size)
    }
    for (let i = 0; i < deaths.length; i += deathStride) {
      if (!deaths[i + 4]) continue
      const age = now.tick - deaths[i + 3] + extraTicks
      const frame = ringFrame(age, { impactTick: 0 })
      if (frame < 0) continue
      const x = Math.round(view.cx + deaths[i]), y = Math.round(view.cy + deaths[i + 1] * projection)
      sprite(x - ring.width / 2, y - ring.height / 2, frame * ring.width, ringRow(abilities.lastBlast.radius), ring.width, ring.height)
    }
    if (fort && hp[fort.keep]) {
      for (let i = 0; i < sections.length; i++) {
        const life = now.wallHp[i]
        if (!life || life === fort.maxHp) continue
        const { x, y } = sections[i]
        const top = y - (fort.walls[i].vertical ? 42 : 33)
        sprite(x - 13, top, 72, gateY, 26, 5)
        sprite(x - 12, top + 1, 72, gateY + 6, Math.ceil(24 * life / fort.maxHp), 3)
      }
    }
    for (let i = 0; i < guards.length; i++) {
      if (guards[i].hp === 0) continue
      const { x, y, creature } = defenders[i]
      const attack = creature.attacks[0]
      const frame = ringFrame(guards[i].attackTick, attack)
      if (frame < 0) continue
      sprite(x - ring.width / 2, y - ring.height / 2, frame * ring.width, ringRow(attack.areaRadius), ring.width, ring.height)
    }
    for (const shot of now.shells) {
      if (victory) break
      const x = Math.round(view.cx + shot.x), y = Math.round(view.cy + shot.y * projection)
      const age = now.tick - shot.impact
      const frame = ringFrame(age + bombard.flightTicks, { impactTick: bombard.flightTicks })
      if (frame >= 0) sprite(x - ring.width / 2, y - ring.height / 2, frame * ring.width, ringRow(bombard.blastRadius), ring.width, ring.height)
    }
    drawHealth(now)

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.bufferData(gl.ARRAY_BUFFER, instances.subarray(shadowStart, used), gl.STREAM_DRAW)
    // The terrain is on a separate canvas. Keep only the strongest premultiplied shadow per pixel.
    gl.blendEquation(gl.MAX)
    batch(shadowStart, scenery)
    gl.blendEquation(gl.FUNC_ADD)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    batch(scenery, actors)
    // Draw covered pixels first so a nearer soldier always wins.
    gl.depthMask(false)
    gl.depthFunc(gl.GREATER)
    gl.uniform1i(obscured, 1)
    batch(actors, overlays)
    gl.depthFunc(gl.LEQUAL)
    gl.uniform1i(obscured, 0)
    batch(actors, overlays)
    gl.depthMask(true)
    gl.disable(gl.DEPTH_TEST)
    batch(overlays, used)
  }
  return { resize, draw, sheet }
}
