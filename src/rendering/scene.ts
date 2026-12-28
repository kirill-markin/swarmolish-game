import type { Power, UnitId } from '../content/units.ts'
import { bombard } from '../content/bombard.ts'
import { bolt, outpostSpec } from '../content/buildings.ts'
import { blast, fireArrow, fireTile, pulse, pulseTile } from './abilities.ts'
import { repairInterval, supportingTower } from '../simulation/support.ts'
import { chimneys } from './outposts.ts'
import {
  abilityY, arrival, badgeSize, badgeTile, boltTiles, damageY, meterTile, sailTiles, siteDamageX, siteFrames, smoke,
  type Badge, type SiteKind,
} from './sheet.ts'
import { reach, shellX, towerY } from './bombard.ts'
import { archerY, arrowSize, arrowY, bowFrame } from './archer.ts'
import { archer, defenderUnit, faction, infantry, troop, type Faction, type SettlementUnit } from '../content/creatures.ts'
import { deathStride, deathTicks, effectTicks, guardStrike, isVictory, projection, siteSpec, stepMs, stride, vanishTicks, type GameSnapshot, type Level, type Point, type View } from '../world.ts'
import { castleY, directions, infantryAttackFrame, movementFrame, tile } from './troop.ts'
import { atlas, bar, collapseTiles, flame, guardBar, passOffset, towerBar } from './soldier.ts'
import { damageStage, debris, embers, towerDamageX, towerFrames } from './damage.ts'
import { armor, guardFrame, headFrame } from './guard.ts'
import { deathFrames, guardDeath, infantryDeath, ring, ringFrame, ringRow } from './effects.ts'
import { gateHeight, gateY, rubble, sideBase, wallBase, wallTile, wallY } from './rampart.ts'
import { castX, castY } from './lighting.ts'
import { shade, type Shadow } from './shadows.ts'
import { vanishFrames, vanishRow } from './vanish.ts'
import { forestFade, landscapeHeight, landscapeY, ridgeX } from './landscape.ts'
import { drawDamageNumbers } from './numbers.ts'
import { field } from './field.ts'

// Keeps and bombard towers have no kind and use their own sprite rows.
type Site = Point & { tower: boolean, kind: SiteKind | undefined, index: number, maxHp: number, barTop: number, radius: number, meter: typeof bar }
type Defender = Point & { creature: SettlementUnit, barTop: number, buffed?: 'arsenal' | 'barracks' }

const siteBase = 8
const buildingBarTicks = Math.round(2500 / stepMs)

function clearBar(guard: Defender, top: number, other: Site | Defender, meter: typeof bar) {
  const offset = other.x - guard.x
  const gap = (meter.width + guardBar.width) / 2 + 6
  const otherBuffed = 'buffed' in other && other.buffed
  if (offset >= gap + (guard.buffed ? badgeSize : 0) || -offset >= gap + (otherBuffed ? badgeSize : 0)) return top
  const height = guardBar.height + 7 + 3 * (Number(!!guard.buffed) + Number(!!otherBuffed))
  if (Math.abs(top - other.barTop) >= height) return top
  return other.barTop - height
}

function direction(angle: number) {
  return (Math.round(angle * directions / (2 * Math.PI)) + directions) % directions
}

// A visible sprite can have its feet outside the viewport. Keep those rows distinct.
const depthMargin = 128
const untinted = -1
const vertex = `#version 300 es
layout(location=0) in vec2 position;
layout(location=1) in vec2 source;
layout(location=2) in vec2 size;
layout(location=3) in vec2 depthAndTeam;
uniform vec2 viewport;
uniform vec2 sheet;
uniform vec4 mapBounds;
out vec2 forestLight;
out vec2 uv;
flat out float team;
void main(){
  team = depthAndTeam.y;
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  uv = (source + corner * size) / sheet;
  vec2 pixel = position + corner * size;
  forestLight = source.y >= ${landscapeY}. && source.y < ${landscapeY + landscapeHeight}.
    ? (mapBounds.zw - abs(pixel - mapBounds.xy)) / ${forestFade}. : vec2(1.);
  float row = (depthAndTeam.x + ${depthMargin}.) / (viewport.y + ${2 * depthMargin}.);
  float depth = clamp(1. - 2. * row, -1., 1.);
  vec2 p = pixel / viewport;
  gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., depth, 1.);
}`

const fragment = `#version 300 es
precision highp float;
in vec2 uv;
in vec2 forestLight;
flat in highp float team;
uniform sampler2D sprites;
uniform bool terrainDepth;
uniform bool obscured;
uniform vec3 border;
out vec4 color;
void main(){
  if (terrainDepth) {
    color = vec4(0.);
    return;
  }
  color = texture(sprites, uv);
  if (color.a == 0.) discard;
  vec2 light = clamp(forestLight, 0., 1.);
  color.rgb = mix(border * color.a, color.rgb, light.x * light.y);
  if (obscured) {
    if (team == ${untinted}.) discard;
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
  const terrainDepth = gl.getUniformLocation(program, 'terrainDepth')
  const obscured = gl.getUniformLocation(program, 'obscured')
  const mapBounds = gl.getUniformLocation(program, 'mapBounds')
  const sheet = atlas('humans')
  let infernal: HTMLCanvasElement | undefined
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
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

  let battlefield: Level
  let map: ReturnType<typeof field>
  let landmarks: typeof map.landmarks = []
  let columns: typeof map.columns = []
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
  let lastHp: readonly number[] = []
  const barUntil: number[] = []
  const chippedAt: number[] = []
  const fallen: (number | undefined)[] = []
  let rows = new Int32Array(0)
  let links = new Int32Array(0)
  let staged = new Float32Array(0)
  let instances = new Float32Array(0)
  let used = 0, shadowStart = 0
  function batch(start: number, end: number) {
    if (start === end) return
    for (let i = 0; i < 4; i++) {
      gl.vertexAttribPointer(i, 2, gl.FLOAT, false, 32, (start - shadowStart) * 4 + i * 8)
    }
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, (end - start) / 8)
  }

  function write(buffer: Float32Array, offset: number, x: number, y: number, u: number, v: number, w: number, h: number, feet: number, team: Faction | typeof untinted) {
    buffer[offset++] = x
    buffer[offset++] = y
    buffer[offset++] = u
    buffer[offset++] = v
    buffer[offset++] = w
    buffer[offset++] = h
    buffer[offset++] = feet
    buffer[offset++] = team
    return offset
  }

  function sprite(x: number, y: number, u: number, v: number, w: number, h: number, feet?: number) {
    used = write(instances, used, x, y, u, v, w, h, feet ?? -depthMargin, faction.player)
  }

  function cast(x: number, y: number, { u, v, width, height, left, top }: Shadow, feet?: number) {
    shadowStart -= 8
    write(instances, shadowStart, x - left, y - top, u, v, width, height, feet ?? y, faction.player)
  }

  function health(x: number, top: number, hp: number, maxHp: number, meter: typeof bar) {
    const { width, height, u, v, border } = meter
    const left = x - width / 2
    const fill = Math.min(width, Math.max(minimumFill, Math.round(hp * width / maxHp)))
    sprite(left - border, top, u, v, width + 2 * border, height + 2 * border)
    sprite(left, top + border, u, v + height + 2 * border, fill, height)
  }

  function emblem(x: number, y: number, kind: Badge) {
    const { u, v } = badgeTile(kind)
    sprite(x - badgeSize / 2, y - badgeSize / 2, u, v, badgeSize, badgeSize)
  }

  function flight(from: Point, to: Point, kind: Badge, age: number) {
    if (age >= 24) return
    const t = age / 24
    const lift = reducedMotion.matches ? 0 : Math.round(22 * t)
    emblem(from.x, from.y - 41 - lift, kind)
    emblem(to.x, to.y - 41 - lift, kind)
    if (reducedMotion.matches) return
    emblem(Math.round(from.x + (to.x - from.x) * t), Math.round(from.y + (to.y - from.y) * t - 26 * Math.sin(Math.PI * t)) - 41, kind)
  }

  function drawSupport({ guards, hp, tick, repairs, heals, training }: GameSnapshot) {
    for (let i = 0; i < guards.length; i++) {
      const { hp: life, spawnedAt } = guards[i]
      const { reserveFor } = battlefield.guards[i]
      const age = tick - spawnedAt
      if (!life || !spawnedAt || reserveFor === undefined || age >= arrival.frames * 3) continue
      const { x, y } = defenders[i]
      const post = towers[reserveFor]
      if (!reducedMotion.matches) {
        const u = arrival.u + Math.floor(age / 3) * arrival.size
        sprite(x - arrival.size / 2, y - 64, u, arrival.v, arrival.size, arrival.size)
      }
      emblem(x, y - 27, 'barracks')
      if (hp[post.index]) emblem(post.x, post.barTop - 14, 'barracks')
    }
    for (let i = 0; i < guards.length; i++) {
      const { reserveFor } = battlefield.guards[i]
      if (!training[i] || reserveFor === undefined) continue
      const post = towers[reserveFor]
      const duration = outpostSpec(battlefield.towers[reserveFor].kind).recruit?.ticks
      if (!duration) continue
      const { u, v, width } = meterTile
      const top = post.barTop - 14
      emblem(post.x - 20, top, 'barracks')
      sprite(post.x - 9, top - 3, u, v, width + 2, 6)
      const fill = Math.round(width * (1 - Math.max(0, training[i]) / duration))
      if (fill) sprite(post.x - 8, top - 2, u, v + 7, fill, 4)
    }
    for (const { hospital, guard, tick: start } of heals) {
      if (hp[towers[hospital].index] && guards[guard].hp) flight(towers[hospital], defenders[guard], 'hospital', tick - start)
    }
    for (let i = 0; i < guards.length; i++) {
      if (!guards[i].hp || tick < repairInterval || defenders[i].creature.powers[0].shape === 'heal') continue
      const arsenal = supportingTower(battlefield, hp, 'arsenal', guards[i])
      const barracks = supportingTower(battlefield, hp, 'barracks', guards[i])
      if (arsenal >= 0) flight(towers[arsenal], defenders[i], 'arsenal', tick % repairInterval)
      else if (barracks >= 0) flight(towers[barracks], defenders[i], 'barracks', tick % repairInterval)
    }
    for (const { workshop, target, tick: start } of repairs) {
      if (hp[towers[workshop].index] && hp[target]) flight(towers[workshop], sites[target], 'workshop', tick - start)
    }
  }

  function drawHealth({ guards, hp, tick }: GameSnapshot) {
    for (const { x, barTop, index, maxHp, meter } of sites) {
      if (tick < barUntil[index]) health(x, barTop, hp[index], maxHp, meter)
    }
    for (let i = 0; i < guards.length; i++) {
      if (guards[i].hp === 0) continue
      const defender = defenders[i]
      const { x, y, creature } = defender
      defender.buffed = creature.powers[0].shape === 'heal' ? undefined
        : supportingTower(battlefield, hp, 'arsenal', guards[i]) >= 0 ? 'arsenal'
          : supportingTower(battlefield, hp, 'barracks', guards[i]) >= 0 ? 'barracks' : undefined
      const elevation = guards[i].airborne && creature.movement.kind === 'flight' ? creature.movement.altitude : 0
      let top = y - creature.appearance.height - elevation - 16
      // Lift each bar above any already placed bars, including stacked neighbors.
      let previous: number
      do {
        previous = top
        for (const site of sites) {
          if (tick < barUntil[site.index]) top = clearBar(defender, top, site, site.meter)
        }
        for (let j = 0; j < i; j++) {
          if (guards[j].hp > 0) top = clearBar(defender, top, defenders[j], guardBar)
        }
      } while (top < previous)
      defender.barTop = top
      health(x, top, guards[i].hp, creature.body.maxHp, guardBar)
      if (defender.buffed) emblem(x + guardBar.width / 2 + 13, top + 7, defender.buffed)
    }
  }

  function resize(view: View, level: Level): void {
    // Keep the last point of health visible when the map is scaled down.
    minimumFill = Math.min(bar.width, Math.ceil(view.w / Math.max(1, canvas.clientWidth)))
    if (battlefield !== level) {
      if ((battlefield?.race ?? 'humans') !== level.race) {
        const sprites = level.race === 'humans' ? sheet : infernal ??= atlas('demons')
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sprites)
      }
      map = field(level)
      ground.style.backgroundColor = map.edge
      const rgb = parseInt(map.edge.slice(1), 16)
      gl.uniform3f(gl.getUniformLocation(program, 'border'), (rgb >> 16) / 255, (rgb >> 8 & 255) / 255, (rgb & 255) / 255)
      if (map.mountains) gl.texSubImage2D(gl.TEXTURE_2D, 0, ridgeX, landscapeY, gl.RGBA, gl.UNSIGNED_BYTE, map.mountains)
    }
    battlefield = level
    canvas.width = ground.width = view.w
    canvas.height = ground.height = view.h
    rows = new Int32Array(view.h + 2 * depthMargin)
    gl.viewport(0, 0, view.w, view.h)
    gl.uniform2f(gl.getUniformLocation(program, 'viewport'), view.w, view.h)
    pan(view)
  }

  function pan(view: View): void {
    const level = battlefield
    background.clearRect(0, 0, view.w, view.h)
    const { width, height } = map.canvas
    background.drawImage(map.canvas, view.cx - width / 2, view.cy - height / 2)
    gl.uniform4f(mapBounds, view.cx, view.cy, width / 2, height / 2)
    columns = map.columns.filter(({ x, top, bottom }) =>
      view.cx + x >= 0 && view.cx + x < view.w && view.cy + bottom > 0 && view.cy + top < view.h)
    landmarks = map.landmarks.filter(({ x, y, width, top, height }) =>
      view.cx + x + width / 2 > 0 && view.cx + x - width / 2 < view.w &&
      view.cy + y - top + height > 0 && view.cy + y - top < view.h)
    sites = [...level.buildings, ...level.towers].map(({ x, y, maxHp }, index) => {
      const row = Math.round(view.cy + y * projection)
      const tower = index >= level.buildings.length
      const stronghold = level.buildings[index]?.kind
      const kind = tower ? level.towers[index - level.buildings.length].kind : stronghold === 'keep' ? undefined : stronghold
      const { radius, height } = siteSpec(level, index)
      return {
        x: Math.round(view.cx + x), y: row, barTop: row - height - 12, maxHp, index, tower, kind, radius,
        meter: radius < 40 ? towerBar : bar,
      }
    })
    towers = sites.slice(level.buildings.length)
    defenders = level.guards.map(({ creature }) => ({ x: 0, y: 0, creature: defenderUnit(creature, level.race), barTop: 0 }))
    fort = level.fort
    const project = ({ x, y }: Point) => ({ x: Math.round(view.cx + x), y: Math.round(view.cy + y * projection) })
    sections = fort?.walls.map(project) ?? []
    gate = fort && project(fort.gate)
  }

  function draw(view: View, old: GameSnapshot, now: GameSnapshot, alpha: number, time: number) {
    const { data, count, hp, guards, deaths, erasures } = now
    const victory = isVictory(now)
    if (sessionId !== now.sessionId) {
      sessionId = now.sessionId
      fallen.length = breaches.length = 0
      lastHp = hp
      for (const { index } of sites) {
        chippedAt[index] = -Infinity
        barUntil[index] = 0
      }
      victoryAt = undefined
    }
    if (victory) victoryAt ??= time
    const extraTicks = victoryAt === undefined ? 0 : (time - victoryAt) / stepMs
    const demolitionTime = (now.tick + extraTicks) * stepMs
    const shots = now.arrows.length + now.bolts.length + now.shells.length
    const fatalities = deaths.length / deathStride
    const bodies = count + guards.length + fatalities + erasures.length
    // Shadows grow backward from the scenery batch, sharing positions without a second traversal.
    const scenery = (bodies + sites.length + sections.length + 1 + shots) * 8
    const actorLimit = bodies + 2 * count + shots + 2 * guards.length + fatalities + now.effects.length + 5 * sites.length
    const digits = now.damage.reduce((sum, hit) => sum + String(hit.amount).length, 0)
    const capacity = scenery + (columns.length + landmarks.length + actorLimit + now.shells.length + 4 * sites.length + 13 * guards.length
      + (now.unitHeals?.length ?? 0) + 3 * now.repairs.length + 3 * now.heals.length + (count ? 0 : towers.length) + 3 * sections.length + digits + 2) * 8
    if (instances.length < capacity) instances = new Float32Array(2 * capacity)
    if (links.length < actorLimit) links = new Int32Array(2 * actorLimit)
    if (staged.length < actorLimit * 8) staged = new Float32Array(2 * actorLimit * 8)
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
    shadowStart = scenery
    used = scenery
    for (const { x, top, bottom, base } of columns) {
      sprite(view.cx + x, view.cy + top, 0, 0, 1, bottom - top, view.cy + base)
    }
    const sceneryStart = used
    for (const { x, y, u, v, width, top, height } of landmarks) {
      const feet = view.cy + y
      sprite(view.cx + x - width / 2, feet - top, u, v, width, height, feet)
    }
    if (!count) {
      for (const { x, y, index, kind } of towers) {
        if (!kind && hp[index]) sprite(x - reach.size / 2, y - reach.size / 2, reach.u, towerY, reach.size, reach.size)
      }
    }
    for (const { x, y, index, tower, kind, radius } of sites) {
      if (hp[index]) {
        fallen[index] = undefined
        cast(x, y, !kind ? (tower ? shade.tower : shade.keep)
          : radius >= 30 ? shade.hall : radius >= 25 ? shade.outpost : shade.tower)
        continue
      }
      const start = fallen[index] ??= demolitionTime
      const elapsed = reducedMotion.matches ? Infinity : demolitionTime - start
      if (tower || kind) {
        const frame = Math.min(towerFrames - 1, 1 + Math.floor(elapsed / 90))
        const { u, v } = kind ? siteFrames(kind) : { u: 0, v: towerY }
        sprite(x - 72, y - 115, u + frame * 144, v, 144, 152)
      } else {
        const { u, v } = collapseTiles[Math.min(collapseTiles.length - 1, Math.floor(elapsed / 75))]
        sprite(x - 72, y - 115, u, v, 144, 152)
      }
    }
    if (fort && gate) {
      if (hp[fort.keep]) sprite(gate.x - 32, gate.y + wallBase, 0, gateY + gateHeight, wallTile, wallTile - gateHeight)
      for (let i = 0; i < sections.length; i++) {
        const { x, y } = sections[i]
        const life = now.wallHp[i]
        if (!life) breaches[i] ??= demolitionTime
        const frame = life ? Math.floor(3 * (1 - life / fort.maxHp))
          : reducedMotion.matches ? rubble
          : Math.min(rubble, 3 + Math.floor((demolitionTime - breaches[i]) / 90))
        const vertical = fort.walls[i].vertical
        if (life) cast(x, y, vertical ? shade.side : shade.wall)
        const v = wallY + Number(vertical) * wallTile
        sprite(x - 32, y - 40, wallTile * frame, v, wallTile, wallTile, life ? y + (vertical ? sideBase : wallBase) : undefined)
      }
      if (hp[fort.keep]) {
        cast(gate.x, gate.y, shade.gate)
        sprite(gate.x - 32, gate.y - 40, 0, gateY, wallTile, gateHeight, gate.y + wallBase)
      }
    }
    for (const { x, y, index, tower, kind, maxHp } of sites) {
      if (!hp[index]) continue
      const stage = damageStage(hp[index], maxHp)
      if (kind) {
        const { u, v } = siteFrames(kind)
        sprite(x - 72, y - 115, u + (stage ? siteDamageX + (stage - 1) * 144 : 0), v, 144, 152, y + siteBase)
        if (kind === 'mill') {
          const frame = reducedMotion.matches ? 0 : Math.floor(now.tick / 4) % sailTiles.frames
          sprite(x - sailTiles.size / 2, y - 44 - sailTiles.size / 2, sailTiles.u + frame * sailTiles.size, sailTiles.v,
            sailTiles.size, sailTiles.size, y + siteBase)
        }
      } else {
        const u = stage ? (tower ? towerDamageX : 0) + (stage - 1) * 144 : 0
        sprite(x - 72, y - 115, u, stage ? damageY : tower ? towerY : castleY, 144, 152, y + siteBase)
      }
    }
    // The two actor passes share read-only scenery depth, so both need back-to-front blending.
    rows.fill(-1)
    let queued = 0
    function actor(x: number, y: number, u: number, v: number, w: number, h: number, feet: number,
      team?: Faction | typeof untinted, depth?: number) {
      const base = Math.round(feet)
      const row = base + depthMargin
      if (row < 0 || row >= rows.length || x >= view.w || x + w <= 0) return
      links[queued] = rows[row]
      rows[row] = queued
      write(staged, queued++ * 8, x, y, u, v, w, h, depth ?? base, team ?? faction.player)
    }
    // A strike upfield belongs above its victims but behind the guard. Use the
    // nearest depth so structures cannot hide the warning in the actor pass.
    function drawStrike(state: Point & { facing: number }, swing: number, attack: Extract<Power, { shape: 'forwardCircle' }>, feet: number, team: Faction) {
      const frame = ringFrame(swing, attack)
      if (frame < 0) return
      const center = guardStrike(state, attack)
      const x = Math.round(view.cx + center.x), y = Math.round(view.cy + center.y * projection)
      const u = frame * ring.width, v = ringRow(attack.areaRadius)
      if (team === faction.player || Math.sin(state.facing) < 0) {
        actor(x - ring.width / 2, y - ring.height / 2, u, v, ring.width, ring.height, feet, team, view.h + depthMargin)
      } else {
        sprite(x - ring.width / 2, y - ring.height / 2, u, v, ring.width, ring.height)
      }
    }
    const actors = used
    for (const effect of erasures) {
      const age = now.tick - effect.tick + alpha + extraTicks
      if (age >= vanishTicks) continue
      const frame = Math.floor(age * vanishFrames / vanishTicks)
      const u = sheet.width - (directions - direction(effect.facing)) * tile
      const x = Math.round(view.cx + effect.x), y = Math.round(view.cy + effect.y * projection)
      if (frame < shade.vanish.length) cast(x, y, shade.vanish[frame])
      const appearance = now.unitSpecs?.player[effect.kind].appearance
      const kind = appearance?.kind === 'archer' || effect.kind === troop.archer ? troop.archer : troop.infantry
      actor(x - 16, y - 23, u, vanishRow(frame, kind), tile, tile, y)
    }
    for (let i = 0; i < deaths.length; i += deathStride) {
      const age = now.tick - deaths[i + 3] + extraTicks
      if (age >= deathTicks) continue
      const frame = Math.floor(age * deathFrames / deathTicks)
      const enemy = deaths[i + 2] === faction.enemy
      const unit = now.deathUnits?.[i / deathStride]
      const spec = unit === undefined ? undefined
        : enemy ? now.unitSpecs?.settlement[unit] : now.unitSpecs?.player[unit as UnitId]
      const armored = spec ? spec.appearance.kind === 'armoredGuard' : enemy
      const { v, width, height, feet } = armored ? guardDeath : infantryDeath
      const x = Math.round(view.cx + deaths[i]), y = Math.round(view.cy + deaths[i + 1] * projection)
      cast(x, y, (armored ? shade.fallenGuard : shade.fallenTroop)[frame])
      actor(x - width / 2, y - feet, frame * width, v, width, height, y, deaths[i + 2] as Faction)
      if (deaths[i + 4]) {
        const burst = reducedMotion.matches ? 3 : Math.floor(age * blast.frames / deathTicks)
        actor(x - blast.size / 2, y - blast.feet, burst * blast.size, abilityY, blast.size, blast.size, y, untinted)
      }
    }
    for (let i = 0; i < guards.length; i++) {
      const current = guards[i]
      if (current.hp === 0) continue
      const prev = sameSession && current.attackTick < 0 && current.spawnedAt === old.guards[i].spawnedAt
        ? old.guards[i] : current
      const defender = defenders[i]
      defender.creature = now.unitSpecs?.settlement[i] ?? defender.creature
      defender.x = Math.round(view.cx + prev.x + (current.x - prev.x) * alpha)
      defender.y = Math.round(view.cy + (prev.y + (current.y - prev.y) * alpha) * projection)
      const { x, y, creature } = defender
      const { powers: [power], movement, appearance, faction: team } = creature
      const elevation = current.airborne && movement.kind === 'flight' ? movement.altitude : 0
      if (power.shape === 'forwardCircle' && Math.sin(current.facing) < 0) drawStrike(current, current.attackTick, power, y, team)
      const d = direction(current.facing)
      if (appearance.kind === 'armoredGuard') {
        const frame = guardFrame(current, power, now.tick + i * 7)
        cast(x, y, shade.guard)
        actor(x - armor.width / 2, y - armor.feet - elevation, armor.u + d * armor.width,
          frame * armor.height, armor.width, armor.height, y, team)
        const head = headFrame(d * 2 * Math.PI / directions, frame, appearance.tier, directions)
        actor(x + head.x, y + head.y - elevation, head.u, head.v, head.size, head.size, y, team)
      } else {
        const ranged = appearance.kind === 'archer' || power.shape === 'arrow'
        const phase = current.runPhase < 0 ? -now.tick + current.idleTicks : current.runPhase
        const frame = current.attackTick < 0 ? movementFrame(current.x, current.y, phase, now.tick)
          : ranged ? bowFrame(current.attackTick) : infantryAttackFrame(current.attackTick)
        cast(x, y, shade.troop)
        actor(x - 16, y - 23 - elevation, d * tile, (ranged ? archerY : 0) + frame * tile, tile, tile, y, team)
      }
    }
    const airborne = now.airborne?.length ? new Set(now.airborne) : undefined
    for (let i = 0; i < count * stride; i += stride) {
      const feet = view.cy + position(i, 1) * projection
      const y = Math.round(feet)
      if (y < -tile || y > view.h + tile) continue
      const center = view.cx + position(i, 0)
      const x = Math.round(center)
      if (x < -tile || x > view.w + tile) continue
      const angle = data[i + 2]
      const spec = now.unitSpecs?.player[data[i + 5] as UnitId]
      const power = spec?.powers[0]
      const team = spec?.faction ?? faction.player
      const elevation = airborne?.has(i) && spec?.movement.kind === 'flight' ? spec.movement.altitude : 0
      const ranged = spec ? spec.appearance.kind === 'archer' || power?.shape === 'arrow' : data[i + 5] === troop.archer
      const swing = data[i + 4]
      if (power?.shape === 'forwardCircle') drawStrike({ x: data[i], y: data[i + 1], facing: angle }, swing, power, y, team)
      const d = direction(angle)
      if (spec?.appearance.kind === 'armoredGuard' && power) {
        const frame = guardFrame({ x: data[i], y: data[i + 1], attackTick: swing, runPhase: data[i + 3], idleTicks: 0 }, power, now.tick)
        cast(x, y, shade.guard)
        actor(x - armor.width / 2, y - armor.feet, armor.u + d * armor.width,
          frame * armor.height, armor.width, armor.height, y, team)
        const head = headFrame(d * 2 * Math.PI / directions, frame, spec.appearance.tier, directions)
        actor(x + head.x, y + head.y, head.u, head.v, head.size, head.size, y, team)
        continue
      }
      const frame = swing < -1 ? now.tick % 4 : swing < 0 ? movementFrame(data[i], data[i + 1], data[i + 3], now.tick)
        : ranged ? bowFrame(swing) : infantryAttackFrame(swing)
      const v = (ranged ? archerY : 0) + (victory ? 0 : frame * tile)
      cast(x, y, shade.troop)
      actor(x - 16, y - 23 - elevation, d * tile, v, tile, tile, y, team)
      const age = swing - (power?.impactTick ?? infantry.attacks[0].impactTick)
      if (victory || ranged || (power && power.shape !== 'single') || age < 0 || age > 4) continue
      const hitX = Math.round(center + Math.cos(angle) * 9)
      const hitY = Math.round(feet + Math.sin(angle) * 9 * projection)
      actor(hitX - 8, hitY - 21 - age, 144 + age * 16, castleY, 16, 16, hitY, team)
    }
    for (const shot of now.arrows) {
      if (victory) break
      const t = 1 - (shot.impact - now.tick - alpha) / (shot.flightTicks ?? archer.attacks[0].flightTicks)
      const dx = shot.toX - shot.x, dy = (shot.toY - shot.y) * projection
      const arc = Math.min(60, Math.hypot(dx, dy))
      const x = view.cx + shot.x + dx * t
      const groundY = view.cy + shot.y * projection + dy * t
      const height = 9 + arc * t * (1 - t)
      cast(Math.round(x) + castX(height), Math.round(groundY) + castY(height), shade.arrows[direction(Math.atan2(dy, dx))], Math.round(groundY))
      const dir = direction(Math.atan2(dy + arc * (2 * t - 1), dx))
      if (shot.flaming) {
        const frame = reducedMotion.matches ? 0 : now.tick % fireArrow.frames
        const { u, v } = fireTile(dir, frame)
        const size = fireArrow.size
        actor(Math.round(x) - size / 2, Math.round(groundY - height) - size / 2, u, abilityY + v, size, size, groundY)
      } else {
        actor(Math.round(x) - 8, Math.round(groundY - height) - 8, dir * arrowSize, arrowY, arrowSize, arrowSize, groundY, shot.faction)
      }
    }
    for (const shot of now.bolts) {
      if (victory) break
      const t = 1 - (shot.impact - now.tick - alpha) / bolt.flightTicks
      const dx = shot.toX - shot.x, dy = (shot.toY - shot.y) * projection
      const x = view.cx + shot.x + dx * t
      const groundY = view.cy + shot.y * projection + dy * t
      const arc = Math.min(40, Math.hypot(dx, dy) / 2)
      const height = (shot.height - 6) * (1 - t) + 6 + arc * t * (1 - t)
      const fall = shot.height - 6 - arc * (1 - 2 * t)
      cast(Math.round(x) + castX(height), Math.round(groundY) + castY(height), shade.arrows[direction(Math.atan2(dy, dx))], Math.round(groundY))
      const { u, v, size } = boltTiles
      actor(Math.round(x) - size / 2, Math.round(groundY - height) - size / 2, u + direction(Math.atan2(dy + fall, dx)) * size, v,
        size, size, groundY, faction.enemy)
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
      cast(Math.round(px) + castX(height), Math.round(groundY) + castY(height), shade.shell, Math.round(groundY))
      actor(Math.round(px) - 10, Math.round(groundY - height) - 10, shellX, towerY, 20, 20, groundY, faction.enemy)
    }
    for (const { x, y, index, tower, kind, radius, maxHp } of sites) {
      const current = hp[index], life = lastHp[index]
      if (current !== life) barUntil[index] = current ? now.tick + buildingBarTicks : 0
      if (!current || current > life || reducedMotion.matches) chippedAt[index] = -Infinity
      if (!current) continue
      const stage = damageStage(current, maxHp)
      const base = y + siteBase
      if (kind && !reducedMotion.matches) {
        const frame = Math.floor(now.tick / 7 + index * 2) % smoke.frames
        for (const [dx, dy] of chimneys[kind] ?? []) {
          actor(x + dx - smoke.size / 2, y + dy - smoke.height + 5, smoke.u + frame * smoke.size, smoke.v, smoke.size, smoke.height, base, untinted)
        }
      }
      if (!reducedMotion.matches && current < life
        && (now.tick - chippedAt[index] >= 10 || stage > damageStage(life, maxHp))) chippedAt[index] = now.tick
      const age = Math.floor((now.tick - chippedAt[index]) / 1.5)
      if (age < debris.frames) {
        const side = (Math.floor(chippedAt[index] / 10) + index) % 2 ? 1 : -1
        actor(x + side * Math.round(radius * (tower ? .7 : .9)) - 32, y - 57, debris.u + age * debris.size, damageY, debris.size, debris.size, base, untinted)
      }
      if (stage === 3) {
        const frame = reducedMotion.matches ? 0 : Math.floor((now.tick + index * 5) / 4) % embers.frames
        actor(x + (tower || kind ? 2 : -55), y - 54, embers.u + frame * embers.size, damageY, embers.size, embers.size, base, untinted)
      }
      if (now.burning[index]) {
        const frame = reducedMotion.matches ? 0 : Math.floor(now.tick / 3) % 4
        actor(x - 12, y - 59, flame.u + frame * flame.size, flame.v, flame.size, flame.size, base, untinted)
      }
    }
    for (const effect of now.effects) {
      const age = now.tick - effect.tick + extraTicks
      if (age >= effectTicks) continue
      const frame = reducedMotion.matches ? 1 : Math.floor(age * pulse.frames / effectTicks)
      const { u, v } = pulseTile(effect.kind, frame)
      const x = Math.round(view.cx + effect.x), y = Math.round(view.cy + effect.y * projection)
      actor(x - pulse.size / 2, y - pulse.feet, u, abilityY + v, pulse.size, pulse.size, y, untinted)
    }
    // Walk the linked lists backwards into the upload buffer to preserve ties.
    used += queued * 8
    let offset = used
    for (let row = rows.length - 1; row >= 0; row--) {
      for (let n = rows[row]; n !== -1; n = links[n]) {
        offset -= 8
        for (let j = 0; j < 8; j++) instances[offset + j] = staged[n * 8 + j]
      }
    }
    const overlays = used
    lastHp = hp
    drawSupport(now)
    for (const heal of now.unitHeals ?? []) {
      if (now.tick - heal.tick + extraTicks < effectTicks) {
        emblem(Math.round(view.cx + heal.x), Math.round(view.cy + heal.y * projection) - 25, 'hospital')
      }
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
      const state = guards[i]
      const power = defenders[i].creature.powers[0]
      if (state.hp && power.shape === 'forwardCircle' && Math.sin(state.facing) >= 0) {
        drawStrike(state, state.attackTick, power, defenders[i].y, faction.enemy)
      }
    }
    for (const shot of now.shells) {
      if (victory) break
      const x = Math.round(view.cx + shot.x), y = Math.round(view.cy + shot.y * projection)
      const age = now.tick - shot.impact
      const frame = ringFrame(age + bombard.flightTicks, { impactTick: bombard.flightTicks })
      if (frame >= 0) sprite(x - ring.width / 2, y - ring.height / 2, frame * ring.width, ringRow(bombard.blastRadius), ring.width, ring.height)
    }
    drawHealth(now)
    drawDamageNumbers(view, now.damage, now.tick + (victory ? extraTicks : alpha), reducedMotion.matches, sprite)

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.bufferData(gl.ARRAY_BUFFER, instances.subarray(shadowStart, used), gl.STREAM_DRAW)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    // The hill color is on the ground canvas. Only its depth belongs in this pass.
    if (columns.length) {
      gl.uniform1i(terrainDepth, 1)
      batch(scenery, sceneryStart)
      gl.uniform1i(terrainDepth, 0)
    }
    gl.depthMask(false)
    gl.blendEquation(gl.MAX)
    batch(shadowStart, scenery)
    gl.blendEquation(gl.FUNC_ADD)
    gl.depthMask(true)
    batch(sceneryStart, actors)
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
  return { resize, pan, draw, sheet }
}
