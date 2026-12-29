import type { DepthStrip } from './atlas-depth.ts'
import { battleDensity, inspectionDensity, inspectionFade, prepareZoom } from './atlas-tiles.ts'
import { closeArt } from './close-art.ts'
import type * as CloseUnits from './close-units.ts'
import { preferences } from '../preferences.ts'
import { fortArt, fortTile, slopeShadows } from './fort-art.ts'
import { biomeFor } from '../content/biomes.ts'
import { composeFrame, type DistrictFrame, type SceneFrame } from './frame.ts'
import type { OpenCountry } from './strays.ts'
import type { Race } from '../content/races.ts'
import { canAttack, unitCatalogs, unitFor, type Power, type UnitArt, type UnitSlot } from '../content/units.ts'
import { bombard } from '../content/bombard.ts'
import { bolt, reserveTrainingTicks } from '../content/buildings.ts'
import type { SiteRecipe } from '../content/building-art.ts'
import { materialFor, type MaterialRecipe } from '../content/materials.ts'
import { blast, cinderTile, fireArrow, fireTile, gustTile, pulse, pulseTile } from './abilities.ts'
import { repairInterval, supportingTower } from '../simulation/support.ts'
import { chimneys } from './outposts.ts'
import {
  abilityY, arrival, atlasWidth, badgeSize, badgeTile, boltTiles, damageY, landscapeY, meterTile, siteDamageX, siteFrames, siteFrameWidth, siteHeight, siteSails, smoke,
  type Badge,
} from './sheet.ts'
import { reach, shellX, towerY } from './bombard.ts'
import { arrowSize, arrowY } from './archer.ts'
import { archer, defenderUnit, faction, infantry, troop, type Faction, type SettlementUnit } from '../content/creatures.ts'
import { deathPoseStride, deathStride, deathTicks, deflectionTicks, effectTicks, fortMaterial, guardStrike, healthBarTicks, isVictory, passingPosition, projection, siteFootprint, siteMaterial, siteSpec, stepMs, stride, towerSpec, unitElevation, vanishTicks, type GameSnapshot, type Level, type Point, type View } from '../world.ts'
import { direction, directions, tile } from './troop.ts'
import { bar, impact, flame, guardBar, keepFrames, siteMeter } from './soldier.ts'
import { damageStage, debris, embers, towerFrames } from './damage.ts'
import { deathFrames, guardDeath, infantryDeath, ring, ringFrame, ringRow } from './effects.ts'
import { gateHeight, gateY, rampartFrames, rubble, sideBase, wallBase, wallTile } from './rampart.ts'
import { castX, castY } from './lighting.ts'
import { shade, siteShadow, type Shadow } from './shadows.ts'
import { squash, vanishFrames, vanishRow } from './vanish.ts'
import { groundCenter, landscapeHeight, ridgeX } from './landscape-layout.ts'
import { drawDamageNumbers } from './numbers.ts'
import { requestGround, type Ground } from './grounds.ts'
import { grassColor, sketch } from './sketch.ts'
import type { UnitSheet } from './sheets.ts'
import { fallenFrame, poseHeight, relaxedFrame, starterFrames, unitAnimationFrame, unitFrame, unitFrames, unitTop, unitPageWidth, unitViews, type UnitFrame } from './unit-sheet.ts'
import { deathTransform, eraseTransform, fallingElevation, shadowTransform, unitTransforms } from './unit-effects.ts'

const openingFrames = [starterFrames(unitCatalogs.humans), starterFrames(unitCatalogs.demons)] as const

type Site = Point & {
  tower: boolean, recipe: SiteRecipe | 'keep', art: MaterialRecipe, index: number, maxHp: number, barTop: number,
  artRadius: number, meter: typeof bar, artillery: boolean,
}
type Defender = Point & { barTop: number, creature: SettlementUnit }
type Texture = { handle: WebGLTexture, sheet: ImageBitmap, rows: number }

const siteBase = 8
const revealMs = 200
// Uploading a whole sheet at once drops frames.
const stripRows = 256

// A visible sprite can have its feet outside the viewport. Keep those rows distinct.
const depthMargin = 144
const untinted = -1
const exposed = 2
const neutral = 3
// Store the team in the remainder of the instance style so poses reuse the existing instance layout.
const teamCount = 5
const transforms = unitTransforms.map(components => `vec4(${components.map(value => value.toFixed(5)).join(',')})`).join(',')
const vertex = `#version 300 es
layout(location=0) in vec2 position;
layout(location=1) in vec2 source;
layout(location=2) in vec2 size;
layout(location=3) in vec2 depthAndTeam;
uniform vec2 viewport;
uniform vec2 sheet;
uniform vec2 unitSize[2];
uniform float landscapeOpacity;
out vec2 uv;
out vec2 local;
flat out vec2 extent;
flat out float material;
flat out vec2 selection;
flat out vec4 region;
flat out vec4 crop;
uniform highp sampler2D detailFrames;
uniform vec4 detailRect[4];
uniform vec4 weights;
flat out float team;
flat out float unitPage;
flat out float opacity;
flat out float silhouette;
const vec4 poses[${unitTransforms.length}] = vec4[](${transforms});
void main(){
  int style = int(depthAndTeam.y + 1.);
  int pose = style / ${teamCount};
  team = float(style % ${teamCount}) - 1.;
  vec4 transform = poses[pose];
  opacity = transform.w;
  silhouette = float(pose == ${shadowTransform});
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float page = floor(source.x / ${unitPageWidth}.);
  unitPage = page - 1.;
  vec2 origin = vec2(source.x - page * ${unitPageWidth}., source.y);
  extent = size;
  local = corner * size;
  vec2 pitch = 1. / (page == 0. ? sheet : unitSize[int(page) - 1]);
  uv = (origin + local) * pitch;
  selection = vec2(0.);
  region = vec4(0.);
  crop = vec4(0.);
  if (page > 0.) {
    for (int i = 0; i < 4; i++) {
      vec4 r = detailRect[i];
      vec2 at = source - r.xy;
      if (weights[i] > 0. && all(greaterThanEqual(at,vec2(0.))) && all(lessThan(at,r.zw))) {
        selection = vec2(float(i),weights[i]);
        // Shadow strips follow the bodies and have a different row height.
        int row = int(round(at.y / size.y));
        if (row >= ${unitFrames}) row = ${2 * unitFrames} - int(round((r.w - at.y) / size.y));
        int index = (row * ${unitViews} + int(round(at.x / size.x))) * 2;
        region = texelFetch(detailFrames, ivec2(index, i), 0);
        crop = texelFetch(detailFrames, ivec2(index + 1, i), 0);
      }
    }
  }
  vec2 offset = corner * size;
  vec2 pixel = position + vec2(offset.x * transform.x + offset.y * transform.z, offset.y * transform.y);
  bool landscape = page == 0. && source.y >= ${landscapeY}. && source.y < ${landscapeY + landscapeHeight}.;
  material = page > 0. ? 1. : landscape ? 3. : (size.x == ${siteFrameWidth}. && size.y == ${siteHeight}. || size.x == ${fortTile}. && size.y == ${fortTile}.) ? 2. : 0.;
  opacity *= landscape ? landscapeOpacity : 1.;
  float row = (depthAndTeam.x + ${depthMargin}.) / (viewport.y + ${2 * depthMargin}.);
  float depth = clamp(1. - 2. * row, -1., 1.);
  vec2 p = pixel / viewport;
  gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., depth, 1.);
}`

const fragment = `#version 300 es
precision highp float;
in vec2 uv;
flat in highp float team;
flat in highp float unitPage;
flat in highp float opacity;
flat in highp float silhouette;
uniform sampler2D sprites;
uniform sampler2D humanUnits;
uniform sampler2D demonUnits;
uniform bool terrainDepth;
uniform bool obscured;
out vec4 color;
${closeArt}
void main(){
  if (terrainDepth) {
    color = vec4(0.);
    return;
  }
  color = unitPage < 0. ? sampleArt(sprites) : closeColor();
  if (color.a == 0.) discard;
  if (silhouette > 0.) {
    color = vec4(vec3(41., 34., 60.) / 255., 1.) * (color.a * opacity);
    return;
  }
  if (team == ${exposed}.) color.rgb = mix(color.rgb, vec3(1., .22, .58) * color.a, .75);
  if (obscured) {
    if (team == ${untinted}.) discard;
    if (team == ${neutral}.) {
      color.rgb = vec3(dot(color.rgb, vec3(.299, .587, .114)));
    } else {
      vec3 tint = team == 0. ? vec3(.24, .93, 1.) : vec3(1., .42, .22);
      color.rgb = mix(color.rgb, tint * color.a, .42);
    }
    color *= .52;
  }
  color *= opacity;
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

function renderer(canvas: HTMLCanvasElement, ground: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { antialias: false, depth: true })
  const terrain = ground.getContext('2d')
  if (!context || !terrain) throw new Error('Swarmolish requires WebGL 2 and Canvas 2D')
  const gl = context, background = terrain
  const program = programFor(gl)
  gl.useProgram(program)
  const detail = gl.getUniformLocation(program, 'detail')
  const sheetSize = gl.getUniformLocation(program, 'sheet')
  const terrainDepth = gl.getUniformLocation(program, 'terrainDepth')
  const obscured = gl.getUniformLocation(program, 'obscured')
  const landscapeOpacity = gl.getUniformLocation(program, 'landscapeOpacity')
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribDivisor(i, 1)
  }

  const textureLimit = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
  const unitSizes = ['unitSize[0]', 'unitSize[1]'].map(name => gl.getUniformLocation(program, name))
  const unitTextures = [0, 1].map(page => {
    const handle = gl.createTexture()
    gl.activeTexture(gl.TEXTURE1 + page)
    gl.bindTexture(gl.TEXTURE_2D, handle)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.uniform2f(unitSizes[page], 1, 1)
    gl.uniform1i(gl.getUniformLocation(program, page ? 'demonUnits' : 'humanUnits'), page + 1)
    return { handle, starter: false, shown: undefined as Texture | undefined }
  })
  gl.activeTexture(gl.TEXTURE0)
  let shown: Texture | undefined
  const textures = new Map<ImageBitmap, Texture>()
  function allocate({ width, height }: ImageBitmap): WebGLTexture {
    if (Math.max(width, height) > textureLimit) {
      throw new RangeError(`Swarmolish requires a ${width}×${height} texture. WebGL reports a ${textureLimit}px limit.`)
    }
    const handle = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, handle)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    return handle
  }

  function uploadStrip(next: ImageBitmap, pending: Texture | undefined, displayed: WebGLTexture | null): Texture {
    pending ??= { handle: allocate(next), sheet: next, rows: 0 }
    const { handle, rows } = pending
    const height = Math.min(stripRows, next.height - rows)
    if (height) {
      gl.bindTexture(gl.TEXTURE_2D, handle)
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, rows)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, rows, next.width, height, gl.RGBA, gl.UNSIGNED_BYTE, next)
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0)
      gl.bindTexture(gl.TEXTURE_2D, displayed)
      pending.rows += height
    }
    return pending
  }

  function prepareSheet(next: ImageBitmap): boolean {
    const pending = textures.get(next)
    if (pending?.rows === next.height) return true
    textures.set(next, uploadStrip(next, pending, shown?.handle ?? null))
    return false
  }

  function setSheet(next: ImageBitmap): void {
    if (shown?.sheet === next) return
    const ready = textures.get(next)
    if (ready?.rows !== next.height) throw new Error('Scenery texture is not ready.')
    shown = ready
    gl.bindTexture(gl.TEXTURE_2D, ready.handle)
    gl.uniform2f(sheetSize, next.width, next.height)
  }

  function prepareUnits({ race, bitmap, starter }: UnitSheet): boolean {
    const page = Number(race === 'demons')
    const texture = unitTextures[page]
    if (texture.shown && (texture.shown.sheet === bitmap || starter && !texture.starter)) return true
    const pending = textures.get(bitmap)
    if (pending?.rows === bitmap.height) return true
    gl.activeTexture(gl.TEXTURE1 + page)
    textures.set(bitmap, uploadStrip(bitmap, pending, texture.handle))
    gl.activeTexture(gl.TEXTURE0)
    return false
  }

  function setUnits(next: UnitSheet): void {
    const page = Number(next.race === 'demons')
    const texture = unitTextures[page]
    if (texture.shown && (texture.shown.sheet === next.bitmap || next.starter && !texture.starter)) return
    const ready = textures.get(next.bitmap)
    if (ready?.rows !== next.bitmap.height) {
      throw new Error(`The ${next.race} unit texture is not ready.`)
    }
    gl.activeTexture(gl.TEXTURE1 + page)
    if (!texture.shown) gl.deleteTexture(texture.handle)
    texture.shown = ready
    texture.handle = texture.shown.handle
    texture.starter = next.starter
    gl.bindTexture(gl.TEXTURE_2D, texture.handle)
    gl.uniform2f(unitSizes[page], next.bitmap.width, next.bitmap.height)
    gl.activeTexture(gl.TEXTURE0)
  }

  let close: typeof CloseUnits | undefined
  let prepare: ReturnType<typeof CloseUnits.closeTextures> | undefined
  let requested = false
  let inspecting = false
  let density = 1, scale = 1
  let left = 0, top = 0, right = 0, bottom = 0
  function magnify(view: View, time: number, screen: View | undefined) {
    scale = screen ? innerWidth / screen.w : 1
    inspecting = scale > prepareZoom
    if (screen && inspecting) {
      left = view.cx - screen.cx
      top = view.cy - screen.cy
      right = left + screen.w
      bottom = top + screen.h
    }
    if (inspecting && !requested) {
      requested = true
      void import('./close-units.ts').then(module => {
        close = module
        prepare = close.closeTextures(gl, program)
      }).catch(error => console.warn('Cannot prepare inspection sprites', error))
    }
    density = battleDensity(view) * inspectionDensity(scale)
    while (density > 1 && Math.max(view.w, view.h) * density > 4096) density /= 2
    if (canvas.width !== view.w * density || canvas.height !== view.h * density) {
      canvas.width = view.w * density
      canvas.height = view.h * density
      gl.viewport(0, 0, canvas.width, canvas.height)
    }
    gl.uniform1f(detail, inspectionFade(scale))
    prepare?.(time, scale, unitTextures.map(page => page.starter))
  }
  const layers: DistrictFrame[] = []
  return { canvas, ground, gl, program, background, terrainDepth, obscured, landscapeOpacity, reducedMotion, layers, compose: composeFrame(),
    magnify, get scale() { return scale }, get density() { return density }, get inspecting() { return inspecting },
    inspectPose(race: Race, art: UnitArt, time: number, x: number, y: number, body: UnitFrame) {
      if (close && x + body.width - body.left > left && x - body.left < right &&
        y + body.height - body.feet > top && y - body.feet < bottom) close.closeUnit(race, art, time)
    },
    unitTextures, prepareSheet, setSheet, prepareUnits, setUnits, get sheet() { return shown!.sheet } }
}

export function createScene(canvas: HTMLCanvasElement, ground: HTMLCanvasElement) {
  const shared = renderer(canvas, ground)
  return { ...layer(shared), prepareSheet: shared.prepareSheet, setSheet: shared.setSheet,
    prepareUnits: shared.prepareUnits, setUnits: shared.setUnits, district: () => layer(shared) }
}

function layer(shared: ReturnType<typeof renderer>) {
  const { canvas, ground, gl, program, background, terrainDepth, obscured, landscapeOpacity,
    reducedMotion, unitTextures } = shared
  let battlefield: Level
  let shownView: View
  let map: Ground | undefined
  // Shown until the painted map has faded in over it.
  let plain: OffscreenCanvas | undefined
  let revealedAt: number | undefined
  let groundChanged = false
  let landmarks: Ground['landmarks'] = []
  let columns: Ground['columns'] = []
  let fort: Level['fort']
  let pieces: ReturnType<typeof fortArt> = []
  let sections: Point[] = []
  let gate: Point | undefined
  let wallArt: ReturnType<typeof rampartFrames>, gateArt: ReturnType<typeof rampartFrames>
  const breaches: number[] = []
  let sites: Site[] = []
  let towers: Site[] = []
  let defenders: Defender[] = []
  let minimumFill = 1
  let sessionId: number | undefined
  let lastHp: readonly number[] = []
  const barUntil: number[] = []
  const chippedAt: number[] = []
  const fallen: (number | undefined)[] = []
  let feetBuffer = new Float32Array(0)
  let actorTargets = new Int32Array(0)
  let siteTargets = new Int32Array(0)
  let fieldFrame: SceneFrame | undefined
  let staged = new Float32Array(0)
  let instances = new Float32Array(0)
  let used = 0, shadowStart = 0
  function pick() {
    if (fieldFrame) return { frame: fieldFrame, density: shared.density, depthMargin, height: shownView.h,
      units: unitTextures.map(page => page.shown?.sheet) }
  }

  function batch(start: number, end: number) {
    if (start === end) return
    for (let i = 0; i < 4; i++) {
      gl.vertexAttribPointer(i, 2, gl.FLOAT, false, 32, start * 4 + i * 8)
    }
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, (end - start) / 8)
  }

  function write(buffer: Float32Array, offset: number, x: number, y: number, u: number, v: number, w: number, h: number, feet: number, style: number) {
    buffer[offset++] = x
    buffer[offset++] = y
    buffer[offset++] = u
    buffer[offset++] = v
    buffer[offset++] = w
    buffer[offset++] = h
    buffer[offset++] = feet
    buffer[offset++] = style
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

  function passiveRecovery(hp: readonly number[], guard: Point) {
    return supportingTower(battlefield, hp, 'recovery', guard, i => towerSpec(battlefield.race, battlefield.towers[i]).tactic !== 'charge')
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
      const spec = towerSpec(battlefield.race, battlefield.towers[reserveFor])
      const duration = reserveTrainingTicks(spec, battlefield.reserveTicks?.[reserveFor])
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
      if (!guards[i].hp || tick < repairInterval || !canAttack(defenders[i].creature.powers)) continue
      const arsenal = passiveRecovery(hp, guards[i])
      const barracks = supportingTower(battlefield, hp, 'attack', guards[i])
      if (arsenal) flight(towers[arsenal.index], defenders[i], 'arsenal', tick % repairInterval)
      else if (barracks) flight(towers[barracks.index], defenders[i], 'barracks', tick % repairInterval)
    }
    for (const { workshop, target, tick: start } of repairs) {
      if (hp[towers[workshop].index] && hp[target]) flight(towers[workshop], sites[target], 'workshop', tick - start)
    }
  }

  function unitHealth(x: number, top: number, fraction: number) {
    const { u, v, width, height } = guardBar
    const { density, scale } = shared
    // Round to drawing-buffer pixels so a thin fill survives fractional camera positions.
    const w = Math.max(3, Math.round(Math.min(width, 42 / scale) * density))
    const h = Math.max(1, Math.floor(height * density / Math.max(1, scale)))
    const inset = Number(h >= 3)
    const left = Math.round(x * density - w / 2) / density
    const y = Math.round(top * density - h) / density
    sprite(left, y, u, v, w / density, h / density)
    const fill = Math.max(1, Math.round((w - 2) * fraction))
    sprite(left + 1 / density, y + inset / density, u, v + height, fill / density, (h - 2 * inset) / density)
  }

  function drawHealth({ guards, hp, tick }: GameSnapshot) {
    for (const { x, barTop, index, maxHp, meter } of sites) {
      if (tick < barUntil[index]) health(x, barTop, hp[index], maxHp, meter)
    }
    for (let i = 0; i < guards.length; i++) {
      if (guards[i].hp === 0) continue
      const defender = defenders[i]
      const { x, y, creature } = defender
      const art = creature.art ?? unitFor(creature.race, creature.id).art
      const top = y - unitElevation(creature.movement, guards[i].airborne) - unitTop(art)
      defender.barTop = top - 4
      if (tick < (guards[i].hurtUntil ?? 0) && guards[i].hp < creature.body.maxHp) {
        unitHealth(x, top, guards[i].hp / creature.body.maxHp)
      }
      const buff = !canAttack(creature.powers) ? undefined
        : passiveRecovery(hp, guards[i]) ? 'arsenal'
          : supportingTower(battlefield, hp, 'attack', guards[i]) ? 'barracks' : undefined
      if (buff) emblem(x + guardBar.width / 2 + 13, top, buff)
    }
  }

  // Mountains belong to the level and overlay a blank corner of every sheet.
  function uploadMountains(): void {
    if (map?.mountains) gl.texSubImage2D(gl.TEXTURE_2D, 0, ridgeX, landscapeY, gl.RGBA, gl.UNSIGNED_BYTE, map.mountains)
  }

  // Removes the last frame, so a battle entered again does not open on its old ruins.
  function clear(): void {
    fieldFrame = undefined
    ground.style.backgroundColor = grassColor(battlefield.biome)
    background.clearRect(0, 0, shownView.w, shownView.h)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    groundChanged = true
  }

  function resize(view: View, level: Level): void {
    // Keep the last point of health visible when the map is scaled down.
    minimumFill = Math.min(bar.width, Math.ceil(view.w / Math.max(1, canvas.clientWidth)))
    const replaced = battlefield !== level
    if (replaced) {
      sessionId = map = plain = revealedAt = undefined
      ground.style.backgroundColor = grassColor(level.biome)
    }
    battlefield = level
    if (!shownView || shownView.w !== view.w || shownView.h !== view.h) {
      fieldFrame = undefined
      const density = battleDensity(view)
      ground.width = view.w * density
      ground.height = view.h * density
      background.setTransform(density, 0, 0, density, 0, 0)
      gl.uniform2f(gl.getUniformLocation(program, 'viewport'), view.w, view.h)
    }
    pan(view)
    if (map) return
    requestGround(level).then(painted => {
      if (!painted || battlefield !== level) return
      map = painted
      uploadMountains()
      pan(shownView)
    }, reason => {
      if (battlefield === level) throw reason
      console.warn('Cannot paint the ground of an abandoned battle.', { reason })
    })
  }

  function pan(view: View): void {
    const level = battlefield
    shownView = view
    groundChanged = true
    columns = (map?.columns ?? []).filter(({ x, top, bottom }) =>
      view.cx + x >= 0 && view.cx + x < view.w && view.cy + bottom > 0 && view.cy + top < view.h)
    landmarks = (map?.landmarks ?? []).filter(({ x, y, width, top, height }) =>
      view.cx + x + width / 2 > 0 && view.cx + x - width / 2 < view.w &&
      view.cy + y - top + height > 0 && view.cy + y - top < view.h)
    sites = [...level.buildings, ...level.towers].map((site, index) => {
      const { x, y, maxHp } = site
      const row = Math.round(view.cy + y * projection)
      const tower = index >= level.buildings.length
      const spec = siteSpec(level, index)
      const { height } = siteFootprint(site, spec)
      const { radius: artRadius, art: recipe } = spec
      return {
        x: Math.round(view.cx + x), y: row, barTop: row - height - 12, maxHp, index, tower, recipe, artRadius, artillery: 'bombard' in spec && !!spec.bombard,
        art: materialFor(siteMaterial(level, index)).art,
        meter: siteMeter(artRadius),
      }
    })
    towers = sites.slice(level.buildings.length)
    defenders = level.guards.map(({ creature }) => ({ x: 0, y: 0, creature: defenderUnit(creature, level.race), barTop: 0 }))
    fort = level.fort
    const project = ({ x, y }: Point) => ({ x: Math.round(view.cx + x), y: Math.round(view.cy + y * projection) })
    sections = fort?.walls.map(project) ?? []
    gate = fort && project(fort.gate)
    pieces = []
    if (fort) {
      const wall = materialFor(fortMaterial(level.race, fort, 'rampart')).art
      const entry = materialFor(fortMaterial(level.race, fort, 'gate')).art
      wallArt = rampartFrames(wall)
      gateArt = rampartFrames(entry)
      pieces = fortArt(fort, level.buildings[fort.keep], wall, entry).map(p => ({ ...p, ...project(p) }))
    }
  }

  // Called with the sprites so the ground never appears without its buildings.
  function drawGround(view: View, time: number, outer?: DepthStrip[]): void {
    let opacity = 1
    if (map && plain) {
      revealedAt ??= time
      if (!reducedMotion.matches) opacity = Math.min(1, (time - revealedAt) / revealMs)
      if (opacity === 1) plain = undefined
      groundChanged = true
    }
    if (!groundChanged) return
    groundChanged = false
    if (!map && !outer) plain ??= sketch(battlefield)
    ground.style.backgroundColor = biomeFor(battlefield.biome).sketch.edge
    gl.uniform1f(landscapeOpacity, opacity)
    const { cx, cy } = groundCenter(battlefield)
    background.clearRect(0, 0, view.w, view.h)
    if (plain) background.drawImage(plain, view.cx - cx, view.cy - cy)
    if (!map) return
    background.globalAlpha = opacity
    background.drawImage(map.image, view.cx - cx, view.cy - cy)
    background.globalAlpha = 1
  }

  function draw(view: View, old: GameSnapshot, now: GameSnapshot, alpha: number, time: number, world?: {
    idleSince?: number, outer?: DepthStrip[], screen?: View, country?: OpenCountry, neighbors?: () => void
  }) {
    shared.magnify(view, time, world?.screen)
    drawGround(view, time, world?.outer)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    shared.layers.length = 0
    stage(view, old, now, alpha, time, shared.sheet, undefined, world?.idleSince, world?.outer, world?.country)
    world?.neighbors?.()
    fieldFrame = shared.compose(shared.layers)
    paint(fieldFrame)
  }

  function overlay(id: number, level: Level, view: View, page: ImageBitmap, old: GameSnapshot, now: GameSnapshot, alpha: number, time: number, idleSince?: number) {
    if (battlefield !== level || view.cx !== shownView.cx || view.cy !== shownView.cy || view.h !== shownView.h || view.w !== shownView.w) {
      battlefield = level
      pan(view)
    }
    stage(view, old, now, alpha, time, page, id, idleSince)
  }

  function stage(view: View, old: GameSnapshot, now: GameSnapshot, alpha: number, time: number, page: ImageBitmap,
    id: number | undefined, idleSince?: number, outer?: DepthStrip[], country?: OpenCountry) {
    const { density, inspecting } = shared
    const snap = (value: number) => Math.round(value * density) / density
    const { data, count, hp, guards, deaths, erasures } = now
    const victory = isVictory(now)
    const combat = idleSince === undefined && !victory
    if (sessionId !== now.sessionId) {
      sessionId = now.sessionId
      fallen.length = breaches.length = 0
      hp.forEach((value, i) => { if (!value) fallen[i] = -Infinity })
      now.wallHp.forEach((value, i) => { if (!value) breaches[i] = -Infinity })
      lastHp = hp
      for (const { index } of sites) {
        chippedAt[index] = -Infinity
        barUntil[index] = 0
      }
    }
    const extraTicks = idleSince === undefined ? 0 : Math.max(0, time - idleSince) / stepMs
    const idleTicks = Math.floor(extraTicks)
    const demolitionTime = now.tick * stepMs
    const shots = now.arrows.length + now.bolts.length + now.shells.length
    const fatalities = deaths.length / deathStride
    const bodies = count + guards.length + fatalities + erasures.length + (country?.troops.length ?? 0)
    // Shadows grow backward from the scenery batch, sharing positions without a second traversal.
    const scenery = (bodies + sites.length + sections.length + 1 + shots) * 8
    const deflections = now.deflections ?? []
    const siteEffects = now.siteEffects ?? []
    const { numbers, effects } = preferences
    let digits = 0, flashes = 0
    for (const hit of now.damage) {
      if (numbers) digits += String(hit.amount).length
      if (effects && hit.flash !== undefined && now.tick + extraTicks - hit.tick < impact.frames) flashes++
    }
    const actorLimit = 2 * deflections.length + siteEffects.length + 3 * bodies + shots + now.effects.length + 5 * sites.length + flashes + (now.powerImpacts?.length ?? 0)
    const capacity = scenery + (columns.length + (outer?.length ?? 0) + landmarks.length + (now.powerImpacts?.length ?? 0) + now.shells.length
      + 6 * sites.length + 16 * guards.length + 2 * (now.wounded?.length ?? 0) + 2 * siteEffects.length + (now.unitHeals?.length ?? 0) + 3 * now.repairs.length
      + 3 * now.heals.length + (count ? 0 : towers.length) + 3 * sections.length + pieces.length + digits + 2) * 8
    if (instances.length < capacity) instances = new Float32Array(2 * capacity)
    if (feetBuffer.length < actorLimit) {
      feetBuffer = new Float32Array(2 * actorLimit)
      actorTargets = new Int32Array(feetBuffer.length)
      staged = new Float32Array(feetBuffer.length * 8)
    }
    if (siteTargets.length < 2 * sites.length) siteTargets = new Int32Array(2 * sites.length)
    const sameSession = old.sessionId === now.sessionId
    const sharedLength = sameSession && old.rosterRevision === now.rosterRevision ? old.count * stride : 0
    const position = (i: number, axis: 0 | 1) => {
      const current = data[i + axis]
      if (data[i + 4] < -1) return passingPosition(data, i, axis, now.tick + alpha)
      return i >= sharedLength ? current : old.data[i + axis] + (current - old.data[i + axis]) * alpha
    }
    shadowStart = scenery
    used = scenery
    for (const { x, top, bottom, base } of columns) {
      sprite(view.cx + x, view.cy + top, 0, 0, 1, bottom - top, view.cy + base)
    }
    if (outer) for (const { x, width, top, bottom, base } of outer) {
      sprite(view.cx + x, view.cy + top, 0, 0, width, bottom - top, view.cy + base)
    }
    const sceneryStart = used
    for (const { x, y, u, v, width, top, height } of landmarks) {
      const feet = view.cy + y
      sprite(view.cx + x - width / 2, feet - top, u, landscapeY + v, width, height, feet)
    }
    if (!count) {
      for (const { x, y, index, artillery } of towers) {
        if (artillery && hp[index]) sprite(x - reach.size / 2, y - reach.size / 2, reach.u, towerY, reach.size, reach.size)
      }
    }
    for (const { x, y, index, recipe, artRadius, art } of sites) {
      if (hp[index]) {
        fallen[index] = undefined
        cast(x, y, siteShadow(recipe, artRadius))
        continue
      }
      const start = fallen[index] ??= demolitionTime
      const elapsed = reducedMotion.matches ? Infinity : demolitionTime - start
      if (recipe !== 'keep') {
        const frame = Math.min(towerFrames - 1, 1 + Math.floor(elapsed / 90))
        const { u, v } = siteFrames(recipe, art)
        sprite(x - 72, y - 115, u + frame * siteFrameWidth, v, siteFrameWidth, siteHeight)
      } else {
        const { collapse } = keepFrames(art)
        const { u, v } = collapse[Math.min(collapse.length - 1, Math.floor(elapsed / 75))]
        sprite(x - 72, y - 115, u, v, siteFrameWidth, siteHeight)
      }
    }
    if (fort && gate) {
      const wallFrame = (i: number) => {
        const life = now.wallHp[i]
        if (!life) breaches[i] ??= demolitionTime
        return life ? Math.floor(3 * (1 - life / fort!.maxHp))
          : reducedMotion.matches ? rubble
          : Math.min(rubble, 3 + Math.floor((demolitionTime - breaches[i]) / 90))
      }
      for (const { x, y, kind, index, frames } of pieces) {
        const frame = index < 0 ? 0 : wallFrame(index)
        if (index < 0 && !hp[fort.keep]) continue
        if (kind < 8 && frame < 3) cast(x, y, slopeShadows[kind % 2])
        const { u, v } = frames[frame]
        sprite(x - 32, y - 48, u, v, fortTile, fortTile, frame < 3 ? y + (kind >= 8 ? 12 : 4) : undefined)
      }
      if (!pieces.length) {
        if (hp[fort.keep]) sprite(gate.x - 32, gate.y + wallBase, gateArt.u, gateArt.gate + gateHeight, wallTile, wallTile - gateHeight)
        for (let i = 0; i < sections.length; i++) {
          const { x, y } = sections[i]
          const life = now.wallHp[i], frame = wallFrame(i)
          const vertical = fort.walls[i].vertical
          if (life) cast(x, y, vertical ? shade.side : shade.wall)
          const v = wallArt.wall + Number(vertical) * wallTile
          sprite(x - 32, y - 40, wallArt.u + wallTile * frame, v, wallTile, wallTile, life ? y + (vertical ? sideBase : wallBase) : undefined)
        }
        if (hp[fort.keep]) {
          cast(gate.x, gate.y, shade.gate)
          sprite(gate.x - 32, gate.y - 40, gateArt.u, gateArt.gate, wallTile, gateHeight, gate.y + wallBase)
        }
      }
    }
    const siteStart = used
    function siteSprite(index: number, x: number, y: number, u: number, v: number, w: number, h: number, depth: number) {
      siteTargets[(used - siteStart) / 8] = index
      sprite(x, y, u, v, w, h, depth)
    }
    for (const { x, y, index, recipe, maxHp, art } of sites) {
      if (!hp[index]) continue
      const stage = damageStage(hp[index], maxHp)
      if (recipe !== 'keep') {
        const { u, v } = siteFrames(recipe, art)
        siteSprite(index, x - 72, y - 115, u + (stage ? siteDamageX + (stage - 1) * siteFrameWidth : 0), v, siteFrameWidth, siteHeight, y + siteBase)
        const sails = siteSails(recipe, battlefield.race)
        if (sails && stage < 3) {
          const frame = reducedMotion.matches ? 0 : Math.floor(now.tick / 4) % sails.frames
          siteSprite(index, x + sails.dx - sails.size / 2, y + sails.dy - sails.size / 2, sails.u + frame * sails.size, sails.v,
            sails.size, sails.size, y + siteBase)
        }
      } else {
        const keep = keepFrames(art)
        const u = keep.u + (stage ? (stage - 1) * siteFrameWidth : 0)
        siteSprite(index, x - 72, y - 115, u, stage ? keep.damage : keep.v, siteFrameWidth, siteHeight, y + siteBase)
      }
    }
    let queued = 0
    function actor(x: number, y: number, u: number, v: number, w: number, h: number, feet: number,
      style?: number, depth?: number, target?: number) {
      const transformed = style !== undefined && style >= teamCount
      if (feet < -depthMargin || feet >= view.h + depthMargin || (!transformed && (x >= view.w || x + w <= 0))) return
      feetBuffer[queued] = feet
      actorTargets[queued] = target ?? 0
      write(staged, queued++ * 8, x, y, u, v, w, h, depth ?? feet, style ?? faction.player)
    }
    function drawBody(art: UnitArt, d: number, frame: number, x: number, y: number, elevation: number, race: Race, team: Faction, pose: number, target: number | undefined) {
      if (elevation > 0 && pose === 0 && frame >= 8) frame = 0
      const tile = unitFrame(art, d, frame)
      if (inspecting) shared.inspectPose(race, art, time, x, y - elevation, tile)
      const page = Number(race === 'demons')
      const [width, height, shear] = unitTransforms[pose]
      const left = snap(x - tile.left * width - tile.feet * shear)
      const top = snap(y - tile.feet * height - elevation)
      const starter = unitTextures[page].starter && openingFrames[page]
      const u = starter ? tile.u - starter.body.u : tile.u
      const v = starter ? tile.v - starter.body.v : tile.v
      const source = u + (page + 1) * unitPageWidth
      if (pose === 0 && elevation > 0) {
        const [wide, rise, slant] = unitTransforms[shadowTransform]
        shadowStart -= 8
        write(instances, shadowStart, x + castX(elevation) - tile.left * wide - tile.feet * slant,
          y + castY(elevation) - tile.feet * rise, source, v, tile.width, tile.height, y, teamCount * shadowTransform)
      } else if (pose === 0 || frame === fallenFrame) {
        const row = starter ? tile.shadowV - starter.body.v : tile.shadowV
        shadowStart -= 8
        write(instances, shadowStart, left + castX(elevation), top + tile.shadowOffset + elevation + castY(elevation),
          source, row, tile.width, tile.shadowRows, y, teamCount * pose)
      }
      actor(left, top, source, v, tile.width, tile.height, y, team + teamCount * pose, undefined, target)
    }
    // A strike upfield belongs above its victims but behind the guard. Use the
    // nearest depth so structures cannot hide the warning in the actor pass.
    function drawSweep(center: Point, frame: number, radius: number, feet: number, team: Faction, upfield: boolean) {
      if (frame < 0) return
      const x = Math.round(view.cx + center.x), y = Math.round(view.cy + center.y * projection)
      const u = frame * ring.width, v = ringRow(radius)
      if (team === faction.player || upfield) {
        actor(x - ring.width / 2, y - ring.height / 2, u, v, ring.width, ring.height, feet, team, view.h + depthMargin)
      } else {
        sprite(x - ring.width / 2, y - ring.height / 2, u, v, ring.width, ring.height)
      }
    }
    function drawStrike(state: Point & { facing: number }, swing: number, attack: Extract<Power, { shape: 'forwardCircle' }>,
      feet: number, team: Faction, mixed: boolean) {
      if (mixed && now.powerImpacts && swing >= attack.impactTick) return
      const frame = ringFrame(swing, attack)
      if (frame < 0) return
      drawSweep(guardStrike(state, attack), frame, attack.areaRadius, feet, team, Math.sin(state.facing) < 0)
    }
    const overlayStart = used
    const impactTick = now.tick + Math.floor(extraTicks)
    if (now.powerImpacts) for (const effect of now.powerImpacts) {
      if (effect.faction === faction.player || effect.upfield) {
        drawSweep(effect, ringFrame(impactTick - effect.tick, { impactTick: 0 }), effect.radius,
          view.cy + effect.feetY * projection, effect.faction, effect.upfield)
      }
    }
    function vanish(x: number, y: number, d: number, age: number, elevation: number, race: Race, art: UnitArt) {
      if (age >= vanishTicks) return
      const frame = Math.floor(age * vanishFrames / vanishTicks)
      const u = atlasWidth - (directions - d) * tile
      if (frame < squash.length) {
        cast(x + castX(elevation), snap(y) + castY(elevation), shade.vanish[frame], y)
        drawBody(art, d, 0, x, y, elevation + squash[frame][2], race, faction.player, eraseTransform(frame), undefined)
      }
      actor(x - 16, snap(y) - 23 - elevation, u, vanishRow(frame), tile, tile, y)
    }
    for (const effect of erasures) {
      const spec = now.unitSpecs?.player[effect.kind]
      const race = spec?.race ?? battlefield.playerRace ?? 'humans'
      vanish(snap(view.cx + effect.x), view.cy + effect.y * projection, direction(effect.facing),
        now.tick - effect.tick + alpha + extraTicks, effect.elevation ?? 0, race, spec?.art ?? unitFor(race, effect.kind).art)
    }
    for (let i = 0; i < deaths.length; i += deathStride) {
      const age = now.tick - deaths[i + 3] + (idleSince !== undefined ? extraTicks : alpha)
      if (age >= deathTicks) continue
      const frame = Math.floor(age * deathFrames / deathTicks)
      const enemy = deaths[i + 2] === faction.enemy
      const index = i / deathStride
      const unit = now.deathUnits?.[index]
      const spec = unit === undefined ? undefined
        : enemy ? now.unitSpecs?.settlement[unit] : now.unitSpecs?.player[unit as UnitSlot]
      const art = spec && (spec.art ?? unitFor(spec.race, spec.id).art)
      const armored = art ? poseHeight[art] >= poseHeight.guard0 : enemy
      const x = snap(view.cx + deaths[i]), y = view.cy + deaths[i + 1] * projection
      const facing = now.deathPoses?.[index * deathPoseStride] ?? Math.PI / 4
      const elevation = fallingElevation(now.deathPoses?.[index * deathPoseStride + 1] ?? 0, age)
      if (!art || frame < 3) cast(x + castX(elevation), y + castY(elevation), (armored ? shade.fallenGuard : shade.fallenTroop)[frame], y)
      const team = deaths[i + 2] as Faction
      if (spec && art) {
        drawBody(art, direction(facing), frame < 3 ? 0 : fallenFrame, x, y, elevation, spec.race, team, deathTransform(frame, facing), undefined)
      } else {
        const { v, width, height, feet } = armored ? guardDeath : infantryDeath
        actor(x - width / 2, y - feet, frame * width, v, width, height, y, team)
      }
      if (effects && deaths[i + 4]) {
        const burst = reducedMotion.matches ? 3 : Math.floor(age * blast.frames / deathTicks)
        actor(x - blast.size / 2, y - blast.feet, burst * blast.size, abilityY, blast.size, blast.size, y, untinted)
      }
    }
    for (let i = 0; i < guards.length; i++) {
      const current = guards[i]
      if (current.hp === 0) continue
      const prev = sameSession && current.attackTick < 0 && current.spawnedAt === old.guards[i]?.spawnedAt
        ? old.guards[i] : current
      const defender = defenders[i]
      defender.creature = now.unitSpecs?.settlement[i] ?? defender.creature
      defender.x = snap(view.cx + prev.x + (current.x - prev.x) * alpha)
      const feet = view.cy + (prev.y + (current.y - prev.y) * alpha) * projection
      defender.y = snap(feet)
      const { x, y, creature } = defender
      const { id, race, powers, movement, faction: team } = creature
      const power = powers[current.powerIndex ?? 0]
      const elevation = unitElevation(movement, current.airborne)
      if (combat && power.shape === 'forwardCircle' && Math.sin(current.facing) < 0) drawStrike(current, current.attackTick, power, feet, team, powers.length > 1)
      const d = direction(current.facing)
      const art = creature.art ?? unitFor(race, id).art
      let frame = unitAnimationFrame(idleSince === undefined ? current
        : { ...current, attackTick: -1, runPhase: -1, idleTicks }, power)
      if (!count && !elevation && !battlefield.guards[i].patrol && current.runPhase < 0 && current.attackTick < 0) {
        frame = relaxedFrame(frame, current.rest)
      }
      drawBody(art, d, frame, x, feet, elevation, race, team, 0, -i - 1)
    }
    const airborne = now.airborne?.length ? new Set(now.airborne) : undefined
    for (let i = 0; i < count * stride; i += stride) {
      const feet = view.cy + position(i, 1) * projection
      const y = snap(feet)
      if (y < -depthMargin || y >= view.h + depthMargin) continue
      const center = view.cx + position(i, 0)
      const x = snap(center)
      if (x < -depthMargin || x >= view.w + depthMargin) continue
      const angle = data[i + 2]
      const id = data[i + 5] as UnitSlot
      const spec = now.unitSpecs?.player[id]
      const race = spec?.race ?? battlefield.playerRace ?? 'humans'
      const power = spec?.powers[now.playerPowerIndices?.[i] ?? 0] ?? (id === troop.archer ? archer : infantry).attacks[0]
      const team = spec?.faction ?? faction.player
      const elevation = unitElevation(spec?.movement, airborne?.has(i))
      const swing = data[i + 4]
      const mixed = !!spec && spec.powers.length > 1
      if (combat && power.shape === 'forwardCircle') drawStrike({ x: data[i], y: data[i + 1], facing: angle }, swing, power, feet, team, mixed)
      const d = direction(angle)
      const art = spec?.art ?? unitFor(race, id).art
      const phase = data[i + 3]
      let frame = idleSince !== undefined
        ? unitAnimationFrame({ x: data[i], y: data[i + 1], attackTick: -1, runPhase: -1, idleTicks }, power)
        : swing < -1 ? Math.floor((now.tick + swing + 1) / 3) % 4
        : unitAnimationFrame({ x: data[i], y: data[i + 1], attackTick: swing, runPhase: phase, idleTicks: now.tick + phase }, power)
      const troopId = now.troopIds?.[i / stride]
      if ((victory || now.awaitingRaid) && !elevation && phase < 0 && swing === -1 && troopId !== undefined) {
        frame = relaxedFrame(frame, now.rests?.[i / stride])
      }
      drawBody(art, d, frame, x, feet, elevation, race, team, 0, troopId)
    }
    if (effects) for (const hit of now.damage) {
      const age = Math.floor(now.tick + extraTicks - hit.tick)
      if (hit.flash === undefined || age >= impact.frames) continue
      const x = snap(view.cx + hit.x), y = view.cy + hit.y * projection
      actor(x - impact.size / 2, snap(y) - (hit.elevation ?? 0) - 21 - age, impact.u + age * impact.size,
        impact.v, impact.size, impact.size, y, hit.flash)
    }
    for (const shot of now.arrows) {
      if (!combat) break
      const t = 1 - (shot.impact - now.tick - alpha) / (shot.flightTicks ?? archer.attacks[0].flightTicks)
      const dx = shot.toX - shot.x, dy = (shot.toY - shot.y) * projection
      const arc = Math.min(60, Math.hypot(dx, dy))
      const x = view.cx + shot.x + dx * t
      const groundY = view.cy + shot.y * projection + dy * t
      const sourceElevation = shot.sourceElevation ?? 0
      const lift = (shot.elevation ?? 0) - sourceElevation
      const height = 9 + sourceElevation + lift * t + arc * t * (1 - t)
      cast(Math.round(x) + castX(height), Math.round(groundY) + castY(height), shade.arrows[direction(Math.atan2(dy, dx))], Math.round(groundY))
      const dir = direction(Math.atan2(dy - lift + arc * (2 * t - 1), dx))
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
      if (!combat) break
      const t = 1 - (shot.impact - now.tick - alpha) / bolt.flightTicks
      const dx = shot.toX - shot.x, dy = (shot.toY - shot.y) * projection
      const x = view.cx + shot.x + dx * t
      const groundY = view.cy + shot.y * projection + dy * t
      const arc = Math.min(40, Math.hypot(dx, dy) / 2)
      const arrival = 6 + (shot.elevation ?? 0)
      const height = shot.height * (1 - t) + arrival * t + arc * t * (1 - t)
      const fall = shot.height - arrival - arc * (1 - 2 * t)
      cast(Math.round(x) + castX(height), Math.round(groundY) + castY(height), shade.arrows[direction(Math.atan2(dy, dx))], Math.round(groundY))
      const { u, v, size } = boltTiles
      actor(Math.round(x) - size / 2, Math.round(groundY - height) - size / 2, u + direction(Math.atan2(dy + fall, dx)) * size, v,
        size, size, groundY, faction.enemy)
    }
    for (const shot of now.shells) {
      if (!combat) break
      const origin = towers[shot.tower]
      const x = view.cx + shot.x, y = view.cy + shot.y * projection
      const age = now.tick - shot.impact
      if (age >= 0) continue
      const t = 1 + (age + alpha) / bombard.flightTicks
      const px = origin.x + (x - origin.x) * t
      const groundY = origin.y + (y - origin.y) * t
      const height = (60 + 144 * t) * (1 - t)
      cast(Math.round(px) + castX(height), Math.round(groundY) + castY(height), shade.shell, Math.round(groundY))
      actor(Math.round(px) - 10, Math.round(groundY - height) - 10, shellX, towerY, 20, 20, groundY, faction.enemy)
    }
    for (const { x, y, index, tower, recipe, artRadius, maxHp } of sites) {
      const current = hp[index], life = lastHp[index]
      if (current !== life) barUntil[index] = current ? now.tick + healthBarTicks : 0
      if (!current || current > life || reducedMotion.matches) chippedAt[index] = -Infinity
      if (!current) continue
      const stage = damageStage(current, maxHp)
      const base = y + siteBase
      if (effects && recipe !== 'keep' && recipe !== 'bombard' && !reducedMotion.matches) {
        const frame = Math.floor(now.tick / 7 + index * 2) % smoke.frames
        for (const [dx, dy] of chimneys[battlefield.race][recipe] ?? []) {
          actor(x + dx - smoke.size / 2, y + dy - smoke.height + 5, smoke.u + frame * smoke.size, smoke.v, smoke.size, smoke.height, base, untinted)
        }
      }
      if (!reducedMotion.matches && current < life
        && (now.tick - chippedAt[index] >= 10 || stage > damageStage(life, maxHp))) chippedAt[index] = now.tick
      const age = Math.floor((now.tick - chippedAt[index]) / 1.5)
      if (effects && age < debris.frames) {
        const side = (Math.floor(chippedAt[index] / 10) + index) % 2 ? 1 : -1
        actor(x + side * Math.round(artRadius * (tower ? .7 : .9)) - 32, y - 57, debris.u + age * debris.size, damageY, debris.size, debris.size, base, untinted)
      }
      if (effects && stage === 3) {
        const frame = reducedMotion.matches ? 0 : Math.floor((now.tick + index * 5) / 4) % embers.frames
        actor(x + (recipe === 'keep' ? -55 : 2), y - 54, embers.u + frame * embers.size, damageY, embers.size, embers.size, base, untinted)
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
      const x = snap(view.cx + effect.x), y = view.cy + effect.y * projection
      const mark = effect.kind === 'expose'
      actor(x - pulse.size / 2, snap(y) - pulse.feet - (mark ? 12 : 0), u, abilityY + v, pulse.size, pulse.size, y, mark ? exposed : untinted,
        mark || effect.kind === 'rush' || effect.kind === 'cover' || effect.kind === 'disrupt' ? view.h + depthMargin : undefined)
    }
    for (const effect of siteEffects) {
      if (effect.kind !== 'cinders') continue
      const x = snap(view.cx + effect.point.x), y = view.cy + effect.point.y * projection
      const { u, v, width, height } = cinderTile
      actor(x - width / 2, snap(y) - height / 2, u, abilityY + v, width, height, y, untinted)
    }
    const blocked = pulseTile('shields', 1)
    for (const hit of deflections) {
      const elapsed = now.tick + extraTicks - hit.tick
      if (elapsed >= deflectionTicks) continue
      const x = view.cx + hit.x, y = view.cy + hit.y * projection
      const elevation = hit.elevation ?? 0
      actor(Math.round(x) - pulse.size / 2, Math.round(y) - elevation - pulse.feet, blocked.u, abilityY + blocked.v, pulse.size, pulse.size, y, neutral)
      const age = elapsed + alpha
      if (!effects || reducedMotion.matches || hit.ricochet === undefined || age >= deflectionTicks) continue
      const dx = Math.cos(hit.ricochet), dy = Math.sin(hit.ricochet) * projection
      const feet = y + 2 * age * dy
      const lift = 9 + 3 * age * (1 - age / deflectionTicks)
      const u = direction(Math.atan2(dy, dx)) * arrowSize
      actor(Math.round(x + 2 * age * dx) - 8, Math.round(feet - elevation - lift) - 8, u, arrowY, arrowSize, arrowSize, feet)
    }
    const countryStart = queued
    if (country) {
      const { origin, race, troops } = country
      const cx = view.cx - origin.x, cy = view.cy - origin.y * projection
      for (const unit of troops) {
        const x = snap(cx + unit.x), y = cy + unit.y * projection
        if (x < -depthMargin || x >= view.w + depthMargin || y < -depthMargin || y >= view.h + depthMargin) continue
        const { art, powers } = unitFor(race, unit.slot)
        if (unit.erased !== undefined) {
          vanish(x, y, unit.facing, Math.max(0, time - unit.erased) / stepMs, 0, race, art)
          continue
        }
        const age = Math.floor((time - unit.born) / stepMs)
        const frame = unitAnimationFrame({ x: unit.x, y: unit.y, attackTick: -1, runPhase: unit.phase, idleTicks: age }, powers[0])
        const pose = relaxedFrame(frame, unit.rest)
        drawBody(art, unit.facing, pose, x, y, 0, race, faction.player, 0, unit.slot + 1)
      }
    }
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
      const { powers } = defenders[i].creature
      const power = powers[state.powerIndex ?? 0]
      if (state.hp && power.shape === 'forwardCircle' && Math.sin(state.facing) >= 0) {
        drawStrike(state, state.attackTick, power, defenders[i].y, faction.enemy, powers.length > 1)
      }
    }
    if (now.powerImpacts) for (const effect of now.powerImpacts) {
      if (effect.faction === faction.enemy && !effect.upfield) {
        drawSweep(effect, ringFrame(impactTick - effect.tick, { impactTick: 0 }), effect.radius,
          view.cy + effect.feetY * projection, effect.faction, false)
      }
    }
    for (const shot of now.shells) {
      if (!combat) break
      const x = Math.round(view.cx + shot.x), y = Math.round(view.cy + shot.y * projection)
      const age = now.tick - shot.impact
      const frame = ringFrame(age + bombard.flightTicks, { impactTick: bombard.flightTicks })
      if (frame >= 0) sprite(x - ring.width / 2, y - ring.height / 2, frame * ring.width, ringRow(bombard.blastRadius), ring.width, ring.height)
    }
    if (now.wounded) for (const { offset, fraction } of now.wounded) {
      const id = data[offset + 5] as UnitSlot
      const spec = now.unitSpecs?.player[id]
      const art = spec?.art ?? unitFor(spec?.race ?? battlefield.playerRace ?? 'humans', id).art
      const elevation = unitElevation(spec?.movement, airborne?.has(offset))
      unitHealth(view.cx + position(offset, 0), view.cy + position(offset, 1) * projection - elevation - unitTop(art), fraction)
    }
    drawHealth(now)
    for (const effect of siteEffects) {
      if (effect.kind === 'cinders' || effect.kind === 'spentCharge') continue
      const site = sites[effect.site]
      if (effect.kind === 'gust') {
        const { u, v, width, height } = gustTile
        sprite(site.x - width / 2, site.barTop - height - 4, u, abilityY + v, width, height)
        continue
      }
      if (effect.kind === 'charge') {
        const guard = defenders[effect.guard]
        emblem(site.x, site.barTop - 15, 'arsenal')
        emblem(guard.x, guard.barTop - badgeSize / 2 - 3, 'arsenal')
        continue
      }
      const { u, v } = effect.kind === 'ward' ? blocked : pulseTile('sappers', reducedMotion.matches ? 2 : Math.floor(now.tick / 3) % 4)
      sprite(site.x - pulse.size / 2, site.barTop - pulse.size, u, abilityY + v, pulse.size, pulse.size)
      if (effect.kind === 'ward') {
        const guard = defenders[effect.guard]
        sprite(guard.x - guardBar.width / 2 - 13 - pulse.size / 2, guard.barTop - 9, u, abilityY + v, pulse.size, pulse.size)
      }
    }
    if (numbers && idleSince === undefined) drawDamageNumbers(view, now.damage, now.tick + alpha, reducedMotion.matches, sprite)

    shared.layers.push({ id, sheet: page, mountains: map?.mountains, guards, instances, shadowStart, terrainStart: scenery,
      sceneryStart, siteStart, overlayStart, end: used, siteTargets, staged, countryStart, feet: feetBuffer, targets: actorTargets, count: queued })
  }

  function paint({ layers, upload, offsets, actors, end, runs }: SceneFrame) {
    if (!end) return
    gl.bufferData(gl.ARRAY_BUFFER, upload, gl.STREAM_DRAW, 0, end)
    function pass(start: 'shadowStart' | 'terrainStart' | 'sceneryStart' | 'overlayStart',
      stop: 'terrainStart' | 'sceneryStart' | 'overlayStart' | 'end') {
      for (let i = 0; i < layers.length; i++) {
        const layer = layers[i]
        if (layer[start] === layer[stop]) continue
        shared.setSheet(layer.sheet)
        batch(offsets[i] + layer[start], offsets[i] + layer[stop])
      }
    }
    function actorsPass() {
      let start = actors
      shared.setSheet(layers[0].sheet)
      for (let i = 0; i < runs.length; i += 2) {
        batch(start, runs[i])
        start = runs[i]
        shared.setSheet(layers[runs[i + 1]].sheet)
      }
      batch(start, end)
    }
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.uniform1i(terrainDepth, 1)
    pass('terrainStart', 'sceneryStart')
    gl.uniform1i(terrainDepth, 0)
    gl.depthMask(false)
    gl.blendEquation(gl.MAX)
    pass('shadowStart', 'terrainStart')
    gl.blendEquation(gl.FUNC_ADD)
    gl.depthMask(true)
    pass('sceneryStart', 'overlayStart')
    // Both actor passes read the completed terrain and scenery depth of every district.
    gl.depthMask(false)
    gl.depthFunc(gl.GREATER)
    gl.uniform1i(obscured, 1)
    actorsPass()
    gl.depthFunc(gl.LEQUAL)
    gl.uniform1i(obscured, 0)
    actorsPass()
    gl.depthMask(true)
    gl.disable(gl.DEPTH_TEST)
    pass('overlayStart', 'end')
    shared.setSheet(layers[0].sheet)
  }
  const needsGroundFrame = () => groundChanged || !!(map && plain)
  return { clear, resize, pan, draw, overlay, pick, needsGroundFrame }
}
