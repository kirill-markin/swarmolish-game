import { propHeight, propWidth, visibleProps } from './prop-layout.ts'
import { profileColumns } from './contact-profile.ts'
import { actorDensity, prepareZoom } from './atlas-tiles.ts'
import { closeArt, closeBatch, structurePage, wizardPage } from './close-art.ts'
import type * as CloseUnits from './close-units.ts'
import { preferences } from '../preferences.ts'
import { fireballScatter } from '../fireball.ts'
import { wallDepthLimit, wallSlope } from './rampart.ts'
import type { createDefenses } from './defenses.ts'
import type { BattleBar, DamageGroup } from './combat-labels.ts'
import { biomeFor } from '../content/biomes.ts'
import { backgroundDepth, composeFrame, type DistrictFrame, type SceneFrame } from './frame.ts'
import type { OpenCountry } from './strays.ts'
import type { Race } from '../content/races.ts'
import { armyUnit, unitCatalogs, unitFor, type Power, type UnitArt, type UnitSlot } from '../content/units.ts'
import { bombard } from '../content/bombard.ts'
import { bolt } from '../content/buildings.ts'
import type { Site } from './site-art.ts'
import { boulderX, spineX, spineSize } from './magic-tiles.ts'
import { blast, fireArrow, fireTile, pulse, pulseTile } from './abilities.ts'
import type * as BattleUi from '../later-battle-ui.ts'
import {
  abilityY, atlasWidth, badgeSize, badgeTile, boltTiles, landscapeY, siteSails,
  type Badge,
} from './sheet.ts'
import { reach, shellX, towerY } from './bombard.ts'
import { arrowSize, arrowY } from './archer.ts'
import { archer, faction, infantry, troop, type Faction, type SettlementUnit } from '../content/creatures.ts'
import { deathPoseStride, deathStride, deathTicks, deflectionTicks, effectTicks, guardStrike, healthBarTicks, isVictory, passingPosition, projection, stepMs, stride, summonTicks, unitElevation, vanishTicks, type GameSnapshot, type Level, type Point, type View } from '../world.ts'
import { direction, directions, tile } from './troop.ts'
import { impact } from './soldier.ts'
import { damageStage } from './damage.ts'
import { deathFrames, ring, ringFrame, ringRow } from './effects.ts'
import { castX, castY } from './lighting.ts'
import { shade, type Shadow } from './shadows.ts'
import { materialize, summon } from './summon.ts'
import { squash, vanishFrames, vanishRow } from './vanish.ts'
import { groundCenter, landscapeHeight, ridgeX } from './landscape-layout.ts'
import { requestGround, type Ground } from './grounds.ts'
import { grassColor, sketch } from './sketch.ts'
import { loadSheet, type UnitSheet } from './sheets.ts'
import { wizardMaxHp } from '../wizard.ts'
import { wizardFrame, wizardSourceView } from './wizard-frame.ts'
import { fallenFrame, lyingFrame, relaxedFrame, starterFrames, unitAnimationFrame, unitFrame, unitFrames, unitTop, unitPageWidth, unitViews, type FieldArt } from './unit-sheet.ts'
import { colossusOffset, deathTransform, eraseTransform, fallingElevation, fieldHeight, mealTransform, sentryTransform, shadowTransform, summonTransform, teamCount, unitTransforms } from './unit-effects.ts'

const openingFrames = [starterFrames(unitCatalogs.humans), starterFrames(unitCatalogs.demons)] as const
const wizardPoseHeight = 79
// The burst stays at the release point as the arm retracts. North through east to south.
const standingTips = [
  [33, 48], [100, 54], [98, 51], [102, 57], [101, 55],
  [99, 57], [104, 56], [100, 57], [98, 61],
] as const

type Defender = Point & { creature: SettlementUnit }
type Texture = { handle: WebGLTexture, sheet: ImageBitmap, rows: number }

const revealMs = 200
// Uploading a whole sheet at once drops frames.
const stripRows = 256

// A visible sprite can have its feet outside the viewport. Keep those rows distinct.
const troopMargin = 184
// Include the airborne Judge at full summon height, and its offset shadow.
const depthMargin = 336
const firstDeathPose = deathTransform(0, 0)
const untinted = -1
const exposed = 2
const neutral = 3
const reinforced = 4
const transforms = unitTransforms.map(components => `vec4(${components.map(value => value.toFixed(5)).join(',')})`).join(',')
const vertex = `#version 300 es
layout(location=0) in vec2 position;
layout(location=1) in vec2 source;
layout(location=2) in vec2 size;
layout(location=3) in vec2 depthAndTeam;
uniform vec2 viewport;
uniform vec2 sheet;
uniform vec2 unitSize[3];
uniform float landscapeOpacity;
out vec2 uv;
out vec2 local;
flat out float foliage;
flat out vec2 selection;
flat out vec4 region;
flat out vec4 crop;
uniform highp sampler2D detailFrames;
uniform highp sampler2D foundations;
uniform vec4 detailRect[${closeBatch}];
uniform int pageCount;
uniform vec2 weights[${closeBatch}];
flat out float team;
flat out float unitPage;
flat out float opacity;
flat out float silhouette;
const vec4 poses[${unitTransforms.length}] = vec4[](${transforms});
void main(){
  bool label = source.y < 0.;
  int style = label ? 0 : max(0, int(round(depthAndTeam.y)) + 1);
  int pose = style / ${teamCount};
  team = float(style % ${teamCount}) - 1.;
  vec4 transform = poses[pose];
  opacity = transform.w;
  silhouette = float(pose == ${shadowTransform} || pose == ${shadowTransform + colossusOffset});
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float base = depthAndTeam.x;
  if (gl_VertexID >= 12) {
    vec2 point = texelFetch(foundations, ivec2((gl_VertexID - 12) >> 1, -2 - int(depthAndTeam.y)), 0).rg;
    corner = vec2(point.x / size.x, gl_VertexID & 1);
    base += point.y;
  } else if (gl_VertexID >= 4) {
    float edge = .5 - ${wallDepthLimit} / size.x;
    vec4 columns = vec4(0., edge, 1. - edge, 1.);
    corner = vec2(columns[(gl_VertexID - 4) >> 1], gl_VertexID & 1);
  }
  float page = floor(source.x / ${unitPageWidth}.);
  bool structure = page >= ${structurePage}.;
  unitPage = structure ? -1. : page - 1.;
  vec2 origin = mod(abs(source), ${unitPageWidth}.);
  local = corner * (label ? depthAndTeam : size);
  vec2 pitch = 1. / (unitPage < 0. ? sheet : unitSize[int(unitPage)]);
  uv = (origin + local) * pitch;
  selection = vec2(0.);
  region = vec4(0.);
  crop = vec4(0.);
  if (page > 0.) {
    for (int i = 0; i < pageCount; i++) {
      vec4 r = detailRect[i];
      vec2 at = abs(source) - r.xy;
      if (weights[i].x > 0. && all(greaterThanEqual(at,vec2(0.))) && all(lessThan(at,r.zw))) {
        selection = vec2(float(i),weights[i].x);
        int index = int(at.y / ${unitPageWidth}.);
        if (!structure) {
          // Shadow strips follow the bodies and have a different row height.
          int row = int(round(at.y / size.y));
          bool wizard = page == ${wizardPage}.;
          int frames = wizard ? ${wizardFrame.rows} : ${unitFrames};
          int views = wizard ? ${wizardFrame.columns} : ${unitViews};
          int view = int(round(at.x / size.x));
          if (row >= frames) row = 2 * frames - int(round((r.w - at.y) / size.y));
          else if (view > views / 4 && view < 3 * views / 4) local.x = size.x - local.x;
          index = row * views + view;
        }
        index *= 2;
        region = texelFetch(detailFrames, ivec2(index, int(weights[i].y)), 0);
        crop = texelFetch(detailFrames, ivec2(index + 1, int(weights[i].y)), 0);
        break;
      }
    }
  }
  vec2 offset = corner * size;
  vec2 pixel = position + vec2(offset.x * transform.x + offset.y * transform.z, offset.y * transform.y);
  bool landscape = page == 0. && source.y >= ${landscapeY}. && source.y < ${landscapeY + landscapeHeight}.;
  foliage = float(landscape);
  opacity *= landscape ? landscapeOpacity : 1.;
  float slope = 2. * (depthAndTeam.y - round(depthAndTeam.y));
  float row = (base + slope * clamp(local.x - size.x * .5, -${wallDepthLimit}, ${wallDepthLimit}) + ${depthMargin}.) / (viewport.y + ${2 * depthMargin}.);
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
uniform sampler2D wizardUnits;
uniform bool terrainDepth;
uniform bool obscured;
out vec4 color;
${closeArt}
void main(){
  if (terrainDepth) {
    color = vec4(0.);
    return;
  }
  color = closeColor();
  if (color.a == 0.) discard;
  if (silhouette > 0.) {
    color = vec4(vec3(41., 34., 60.) / 255., 1.) * (color.a * opacity);
    return;
  }
  // The shield and roof use blue enamel. Keep their lighting when upgrading to gold.
  if (team == ${reinforced}. && color.b > color.r + .075 && color.b > .24) {
    color.rgb = vec3(1., .72, .24) * min(color.a, color.b * 1.2);
  }
  if (team == ${exposed}.) color.rgb = mix(color.rgb, vec3(1., .22, .58) * color.a, .75);
  if (obscured) {
    if (team == ${untinted}.) discard;
    if (team == ${neutral}.) {
      color.rgb = vec3(dot(color.rgb, vec3(.299, .587, .114)));
    } else {
      vec3 tint = team == 0. || team == ${reinforced}. ? vec3(.24, .93, 1.) : vec3(1., .42, .22);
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

function resizeCanvas(canvas: HTMLCanvasElement, view: View, density: number) {
  const width = view.w * density, height = view.h * density
  if (canvas.width === width && canvas.height === height) return false
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  return true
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
  const dynamicBuffer = gl.createBuffer()
  const terrainBuffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, dynamicBuffer)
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
  const wizardSlot = 4 + closeBatch
  const wizardSampler = gl.getUniformLocation(program, 'wizardUnits')
  gl.uniform2f(gl.getUniformLocation(program, 'unitSize[2]'), wizardFrame.columns * wizardFrame.width,
    wizardFrame.rows * (wizardFrame.height + wizardFrame.shadowRows))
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

  let wizardSheet: Texture | undefined
  let wizardImage: ImageBitmap | undefined
  let loadingWizard = false, retryWizard = 0
  function prepareWizard(time: number) {
    if (!loadingWizard && time >= retryWizard && !wizardImage) {
      loadingWizard = true
      void loadSheet('wizard').then(image => {
        wizardImage = image
      }).catch(reason => {
        retryWizard = performance.now() + 5000
        console.warn('Cannot load wizard artwork.', { reason })
      }).finally(() => { loadingWizard = false })
    }
    const image = wizardImage
    if (image && image !== wizardSheet?.sheet) {
      gl.activeTexture(gl.TEXTURE0 + wizardSlot)
      const pending = uploadStrip(image, textures.get(image), wizardSheet?.handle ?? null)
      textures.set(image, pending)
      if (pending.rows === image.height) {
        wizardSheet = pending
        gl.uniform1i(wizardSampler, wizardSlot)
        gl.bindTexture(gl.TEXTURE_2D, pending.handle)
      }
      gl.activeTexture(gl.TEXTURE0)
    }
    return !!wizardSheet
  }

  let foundationsReady = false
  function prepareFoundations(ui: ReturnType<BattleDrawing>) {
    if (foundationsReady) return
    ui.uploadFoundations(gl, program)
    foundationsReady = true
  }

  let close: ReturnType<typeof CloseUnits.closeTextures> | undefined
  let requested = false
  let atlasTerrain = false
  let inspecting = false
  let density = 1, scale = 1
  const upperRight = { x: 0, y: 0 }
  function magnify(view: View, screen: View | undefined, target: number, useAtlas: boolean) {
    scale = screen ? innerWidth / screen.w : 1
    // The canvas extends beyond the visible screen. All districts share this corner.
    upperRight.x = screen ? view.cx - screen.cx + screen.w : view.w
    upperRight.y = screen ? view.cy - screen.cy : 0
    atlasTerrain = !!screen && useAtlas
    // The district ground has shadows but no crowns. Switch it with the WebGL trees in this frame.
    if (ground.hidden !== atlasTerrain) ground.hidden = atlasTerrain
    inspecting = scale > prepareZoom || target > 1
    if (screen && inspecting) close?.begin(view, screen)
    if (inspecting && !requested) {
      requested = true
      void import('./close-units.ts').then(module => {
        close = module.closeTextures(gl, program, canvas)
      }).catch(error => console.warn('Cannot prepare inspection sprites', error))
    }
    density = actorDensity(view, target, scale)
    if (resizeCanvas(canvas, view, density)) gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform1f(detail, density > 1 ? 1 : 0)
  }
  const layers: DistrictFrame[] = []
  const bars: BattleBar[] = [], labels: number[] = [], hits: DamageGroup[] = []
  return { canvas, ground, gl, program, background, dynamicBuffer, terrainBuffer, terrainDepth, obscured, landscapeOpacity, reducedMotion, layers, bars, labels, hits, compose: composeFrame(),
    magnify, upperRight, get atlasTerrain() { return atlasTerrain }, get close() { return close }, get scale() { return scale }, get density() { return density }, get inspecting() { return inspecting },
    prepareFoundations, prepareWizard, unitTextures, prepareSheet, setSheet, prepareUnits, setUnits, get sheet() { return shown!.sheet } }
}

type BattleDrawing = () => Pick<typeof BattleUi, 'uploadFoundations' | 'propProfile' | 'basaltProfile' | 'sailProfile' | 'settlementMoat' | 'drawMagic' | 'drawSupport' | 'drawHealth' | 'createDefenses' | 'drawLabels' | 'projectSites' | 'standingFrame' | 'collapseFrame' | 'drawSiteEffects' | 'drawColossusAura'>

export function createScene(canvas: HTMLCanvasElement, ground: HTMLCanvasElement, drawing: BattleDrawing) {
  const shared = renderer(canvas, ground)
  return { ...layer(shared, drawing), get scenery() { return shared.sheet }, prepareSheet: shared.prepareSheet, setSheet: shared.setSheet,
    prepareUnits: shared.prepareUnits, setUnits: shared.setUnits, district: () => layer(shared, drawing) }
}

function layer(shared: ReturnType<typeof renderer>, drawing: BattleDrawing) {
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
  let rocks: (Ground['landmarks'][number] & { profile: number })[] = []
  let props: ReturnType<typeof visibleProps> = []
  let columns: Ground['columns'] = []
  let defenses: ReturnType<typeof createDefenses> | undefined
  let sites: Site[] = []
  let towers: Site[] = []
  let defenders: Defender[] = []
  let sessionId: number | undefined
  let lastHp: readonly number[] = []
  const barUntil: number[] = []
  const chippedAt: number[] = []
  const fallen: (number | undefined)[] = []
  let feetBuffer = new Float32Array(0)
  let actorTargets = new Int32Array(0)
  let siteTargets = new Int32Array(0)
  let fieldFrame: SceneFrame | undefined
  let terrainInstances: Float32Array | undefined
  let staged = new Float32Array(0)
  let instances = new Float32Array(0)
  let used = 0, shadowStart = 0
  function pick() {
    if (fieldFrame) return { frame: fieldFrame, terrainInstances, density: shared.density, depthMargin, height: shownView.h,
      units: unitTextures.map(page => page.shown?.sheet) }
  }

  function drawStrip(start: number, end: number, first: number, vertices: number) {
    if (start === end) return
    for (let i = 0; i < 4; i++) {
      gl.vertexAttribPointer(i, 2, gl.FLOAT, false, 32, start * 4 + i * 8)
    }
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, first, vertices, (end - start) / 8)
  }

  const drawBatch = (start: number, end: number) => drawStrip(start, end, 0, 4)
  // Vertices 4–11 add a column at each end of the ground span without splitting atlas frames.
  const drawDefenses = (start: number, end: number) => drawStrip(start, end, 4, 8)

  const drawProfiles = (start: number, end: number) => drawStrip(start, end, 12, 2 * profileColumns)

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
    used = write(instances, used, x, y, u, v, w, h, feet ?? backgroundDepth, faction.player)
  }

  function cast(x: number, y: number, { u, v, width, height, left, top }: Shadow, feet?: number) {
    shadowStart -= 8
    write(instances, shadowStart, x - left, y - top, u, v, width, height, feet ?? y, faction.player)
  }

  function emblem(x: number, y: number, kind: Badge) {
    const { u, v } = badgeTile(kind)
    sprite(x - badgeSize / 2, y - badgeSize / 2, u, v, badgeSize, badgeSize)
  }

  // Mountains belong to the level and overlay a blank corner of every sheet.
  function uploadMountains(): void {
    if (map?.mountains) gl.texSubImage2D(gl.TEXTURE_2D, 0, ridgeX, landscapeY, gl.RGBA, gl.UNSIGNED_BYTE, map.mountains)
  }

  // Removes the last frame, so a battle entered again does not open on its old ruins.
  function clear(): void {
    shared.close?.clearIcons(0)
    fieldFrame = undefined
    ground.style.backgroundColor = grassColor(battlefield.biome)
    background.clearRect(0, 0, shownView.w, shownView.h)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    groundChanged = true
  }

  function resize(view: View, level: Level): void {
    const replaced = battlefield !== level
    if (replaced) {
      sessionId = map = plain = revealedAt = defenses = undefined
      ground.style.backgroundColor = grassColor(level.biome)
    }
    battlefield = level
    if (!shownView || shownView.w !== view.w || shownView.h !== view.h) {
      fieldFrame = undefined
      gl.uniform2f(gl.getUniformLocation(program, 'viewport'), view.w, view.h)
    }
    pan(view)
    if (map || shared.atlasTerrain) return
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
    landmarks = []
    rocks = []
    const ui = drawing()
    for (const tree of map?.landmarks ?? []) {
      const { x, y, width, top, height, u, v } = tree
      if (view.cx + x + width / 2 <= 0 || view.cx + x - width / 2 >= view.w ||
        view.cy + y - top + height <= 0 || view.cy + y - top >= view.h) continue
      const profile = v && ui ? ui.basaltProfile(u, v) : undefined
      if (profile === undefined) landmarks.push(tree)
      else rocks.push({ ...tree, profile })
    }
    props = visibleProps(level.terrain?.world?.props ?? [], view, kind => ui.propProfile(level.race, kind))
    sites = level.buildings.length || level.towers.length ? drawing().projectSites(level, view) : []
    if (sites.length || props.length || rocks.length) shared.prepareFoundations(ui)
    towers = sites.slice(level.buildings.length)
    defenders = level.guards.map(({ creature }) => ({ x: 0, y: 0, creature }))
    if (level.fort || level.cityWall) defenses ??= drawing().createDefenses(level)
  }

  // Called with the sprites so the ground never appears without its buildings.
  function drawGround(view: View, time: number): void {
    let opacity = 1
    if (map && plain) {
      revealedAt ??= time
      if (!reducedMotion.matches) opacity = Math.min(1, (time - revealedAt) / revealMs)
      if (opacity === 1) plain = undefined
      groundChanged = true
    }
    const density = Math.min(1, shared.density)
    if (resizeCanvas(ground, view, density)) {
      background.setTransform(density, 0, 0, density, 0, 0)
      groundChanged = true
    }
    if (!groundChanged) return
    groundChanged = false
    if (!map && !plain) {
      const { fort, buildings, cityWall } = battlefield
      plain = sketch(battlefield, fort && drawing().settlementMoat(fort, buildings[fort.keep], cityWall))
    }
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
    district?: number, idleSince?: number, hoveredSite?: number, outer?: Float32Array, density?: number, atlasTerrain?: boolean, screen?: View, country?: OpenCountry, neighbors?: () => void
  }) {
    shared.magnify(view, world?.screen, world?.screen ? world.density ?? 1 : 1, !!world?.atlasTerrain)
    if (!shared.atlasTerrain) drawGround(view, time)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const { bars, hits, labels } = shared
    bars.length = hits.length = labels.length = 0
    shared.layers.length = 0
    stage(view, old, now, alpha, time, shared.sheet, now.district ?? world?.district, world?.idleSince, world?.hoveredSite, world?.country)
    world?.neighbors?.()
    if (bars.length || hits.length) {
      const zoom = world?.screen ? shared.scale : Math.max(1, canvas.clientWidth / view.w)
      drawing().drawLabels(bars, hits, zoom, shared.density, reducedMotion.matches, labels)
    }
    fieldFrame = shared.compose(shared.layers, labels)
    shared.close?.prepare(time, shared.density, unitTextures, shared.inspecting ? fieldFrame : undefined)
    paint(fieldFrame, world?.outer)
  }

  function overlay(id: number, level: Level, view: View, page: ImageBitmap, old: GameSnapshot, now: GameSnapshot, alpha: number, time: number, idleSince?: number, hoveredSite?: number) {
    if (battlefield !== level || view.cx !== shownView.cx || view.cy !== shownView.cy || view.h !== shownView.h || view.w !== shownView.w) {
      if (battlefield !== level) defenses = undefined
      battlefield = level
      pan(view)
    }
    stage(view, old, now, alpha, time, page, id, idleSince, hoveredSite)
  }

  function stage(view: View, old: GameSnapshot, now: GameSnapshot, alpha: number, time: number, page: ImageBitmap,
    id: number | undefined, idleSince?: number, hoveredSite?: number, country?: OpenCountry) {
    const { density } = shared
    const close = shared.inspecting ? shared.close : undefined
    const snap = (value: number) => Math.round(value * density) / density
    const { data, count, hp, guards, deaths, erasures } = now
    const victory = isVictory(now)
    const combat = idleSince === undefined && !victory
    if (sessionId !== now.sessionId) {
      sessionId = now.sessionId
      fallen.length = 0
      hp.forEach((value, i) => { if (!value) fallen[i] = -Infinity })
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
    const bodies = count + guards.length + (defenses?.sentryCount ?? 0) + (now.civilians?.length ?? 0) + fatalities + erasures.length + (country?.troops.length ?? 0) + Number(!!country?.wizard)
    // Shadows grow backward from the scenery batch, sharing positions without a second traversal.
    const walls = defenses?.count ?? 0, wallSprites = defenses?.sprites ?? 0
    const scenery = (bodies + sites.length + wallSprites + shots) * 8
    const deflections = now.deflections ?? []
    const { numbers, effects } = preferences
    let flashes = 0
    for (const hit of now.damage) {
      if (effects && hit.flash !== undefined && now.tick + extraTicks - hit.tick < impact.frames) flashes++
    }
    const actorLimit = 2 * deflections.length + 3 * bodies + (now.summonedAt?.size ?? 0) + shots + now.effects.length + 5 * sites.length + flashes + (now.powerImpacts?.length ?? 0)
      + 3 // Footfalls from the garrison, attacking army and open country.
    const capacity = scenery + (columns.length + landmarks.length + rocks.length + props.length + (now.powerImpacts?.length ?? 0) + now.shells.length
      + 6 * sites.length + 16 * guards.length + (now.unitHeals?.length ?? 0) + now.repairs.length
      + now.heals.length + (count ? 0 : towers.length) + 2 * walls + wallSprites) * 8
    if (instances.length < capacity) instances = new Float32Array(2 * capacity)
    if (feetBuffer.length < actorLimit) {
      feetBuffer = new Float32Array(2 * actorLimit)
      actorTargets = new Int32Array(feetBuffer.length)
      staged = new Float32Array(feetBuffer.length * 8)
    }
    const targetCount = 2 * sites.length + wallSprites
    if (siteTargets.length < targetCount) siteTargets = new Int32Array(targetCount)
    const sameSession = old.sessionId === now.sessionId
    const sharedLength = sameSession && old.rosterRevision === now.rosterRevision ? old.count * stride : 0
    const position = (i: number, axis: 0 | 1) => {
      const current = data[i + axis]
      if (data[i + 4] < -1) return passingPosition(data, i, axis, now.tick + alpha)
      return i >= sharedLength ? current : old.data[i + axis] + (current - old.data[i + axis]) * alpha
    }
    shadowStart = scenery
    used = scenery
    if (!shared.atlasTerrain) for (const { x, top, bottom, base } of columns) {
      sprite(view.cx + x, view.cy + top, 0, 0, 1, bottom - top, view.cy + base)
    }
    const sceneryStart = used
    // Negative styles below the untinted actor reserve one row per baked contact profile.
    for (const { x, y, u, v, feet, profile } of props) {
      used = write(instances, used, view.cx + x, view.cy + y, u, v, propWidth, propHeight, view.cy + feet, -2 - profile)
    }
    if (!shared.atlasTerrain) for (const { x, y, u, v, width, top, height, profile } of rocks) {
      used = write(instances, used, view.cx + x - width / 2, Math.round(view.cy + y) - top, u, landscapeY + v,
        width, height, view.cy + y, -2 - profile)
    }
    const profileEnd = used
    if (!shared.atlasTerrain) for (const { x, y, u, v, width, top, height } of landmarks) {
      const feet = view.cy + y
      sprite(view.cx + x - width / 2, Math.round(feet) - top, u, landscapeY + v, width, height, feet)
    }
    if (!count) {
      for (const { x, y, index, artillery } of towers) {
        if (artillery && hp[index]) sprite(x - reach.size / 2, y - reach.size / 2, reach.u, towerY, reach.size, reach.size)
      }
    }
    for (const { x, y, index, recipe, shadow, art } of sites) {
      if (hp[index]) {
        fallen[index] = undefined
        cast(x, y, shadow)
        continue
      }
      const start = fallen[index] ??= demolitionTime
      const elapsed = reducedMotion.matches ? Infinity : demolitionTime - start
      const { u, v, w, h, top } = drawing().collapseFrame(recipe, art, elapsed)
      sprite(x - w / 2, y - top, u, v, w, h)
    }
    const siteStart = used
    function siteSprite(index: number, x: number, y: number, u: number, v: number, w: number, h: number, depth?: number, slope?: number) {
      siteTargets[(used - siteStart) / 8] = index
      // A sloping base varies in depth across its width. Pack half its gradient in
      // the fractional part of the style, shared by the vertex shader and picking.
      used = write(instances, used, x, y, u, v, w, h, depth ?? backgroundDepth, (slope ?? 0) * wallSlope / 2)
    }
    defenses?.draw(view, now, demolitionTime, reducedMotion.matches, cast,
      (i, x, y, u, v, w, h, depth, slope) => siteSprite(-1 - i, x, y, u, v, w, h, depth, slope))
    const defenseEnd = used
    for (const { x, y, base, profile, index, recipe, maxHp, art } of sites) {
      if (!hp[index]) continue
      const stage = damageStage(hp[index], maxHp)
      const { u, v, w, h, top } = drawing().standingFrame(recipe, art, stage)
      siteTargets[(used - siteStart) / 8] = index
      used = write(instances, used, x - w / 2, y - top, u, v, w, h, base, -2 - profile)
      const sails = siteSails(recipe, battlefield.race)
      if (sails && stage < 3) {
        const frame = reducedMotion.matches ? 0 : Math.floor(now.tick / 4) % sails.frames
        siteTargets[(used - siteStart) / 8] = index
        used = write(instances, used, x + sails.dx - sails.size / 2, y + sails.dy - sails.size / 2, sails.u + frame * sails.size, sails.v,
          sails.size, sails.size, base, -2 - drawing().sailProfile(art))
      }
    }
    const structureShadowStart = shadowStart
    let queued = 0
    function actor(x: number, y: number, u: number, v: number, w: number, h: number, feet: number,
      style?: number, depth?: number, target?: number) {
      const transformed = style !== undefined && style >= teamCount
      if (feet < -depthMargin || feet >= view.h + depthMargin || (!transformed && (x >= view.w || x + w <= 0))) return
      feetBuffer[queued] = feet
      actorTargets[queued] = target ?? 0
      write(staged, queued++ * 8, x, y, u, v, w, h, depth ?? feet, style ?? faction.player)
    }
    function siteEffect(x: number, y: number, u: number, v: number, w: number, h: number, base: number) {
      actor(x, y, u, v, w, h, base, untinted)
    }
    function drawBody(art: FieldArt, d: number, frame: number, x: number, y: number, elevation: number, race: Race, team: Faction | typeof untinted | typeof reinforced, pose: number, target: number | undefined) {
      const falling = pose >= firstDeathPose && pose < summonTransform(0)
      const summoning = pose >= summonTransform(0) && pose < shadowTransform
      if (elevation > 0 && (pose === 0 || summoning) && frame >= 8) frame = 0
      const tile = unitFrame(art, d, frame)
      const offset = art === 'legendary' ? colossusOffset : 0
      const transform = pose + offset
      const page = Number(race === 'demons')
      const [width, height, shear] = unitTransforms[transform]
      // The attack lunge of a field archer would carry a sentry off the walkway.
      const anchor = pose === sentryTransform ? unitFrame(art, d, 0) : tile
      const left = snap(x - anchor.left * width - anchor.feet * shear)
      const lift = summoning ? materialize[pose - summonTransform(0)][2] : 0
      const top = snap(y - anchor.feet * height - elevation - lift)
      close?.visible(race, art, time, left, top, tile.width * width, tile.height * height)
      const starter = unitTextures[page].starter && openingFrames[page]
      const u = starter ? tile.u - starter.body.u : tile.u
      const v = starter ? tile.v - starter.body.v : tile.v
      const source = u + (page + 1) * unitPageWidth
      if (elevation > 0 && (pose === 0 || falling)) {
        const shadow = shadowTransform + offset
        const [wide, rise, slant] = unitTransforms[shadow]
        const sx = x + castX(elevation) - tile.left * wide - tile.feet * slant
        const sy = y + castY(elevation) - tile.feet * rise
        if (offset) {
          // Project across roofs as well as streets, underneath the other actors.
          close?.visible(race, art, time, sx + tile.height * slant, sy + tile.height * rise,
            tile.width * wide - tile.height * slant, -tile.height * rise)
          actor(sx, sy, source, v, tile.width, tile.height, -depthMargin, teamCount * shadow, view.h + depthMargin)
        } else {
          shadowStart -= 8
          write(instances, shadowStart, sx, sy, source, v, tile.width, tile.height, y, teamCount * shadow)
        }
      } else if (pose === 0 || summoning || falling || pose > sentryTransform) {
        const row = starter ? tile.shadowV - starter.body.v : tile.shadowV
        shadowStart -= 8
        const shadowY = summoning || falling || pose > sentryTransform ? snap(y - (tile.feet - tile.shadowOffset) * height) : top + tile.shadowOffset * height
        write(instances, shadowStart, left + castX(elevation) + (falling ? tile.shadowOffset * shear : 0), shadowY + castY(elevation),
          source, row, tile.width, tile.shadowRows, y, teamCount * transform)
      }
      actor(left, top, source, v, tile.width, tile.height, y, team + teamCount * transform,
        offset && !falling ? view.h + depthMargin : undefined, target)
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
    const animate = effects && !reducedMotion.matches
    function aura(race: Race, x: number, feet: number, elevation: number, phase: number, facing: number) {
      if (!animate || x < -depthMargin || x >= view.w + depthMargin || feet < -depthMargin || feet >= view.h + depthMargin) return
      drawing().drawColossusAura(race, x, feet, elevation, idleSince === undefined ? phase : -1,
        now.tick + alpha + extraTicks, shared.labels, facing, siteEffect)
    }
    const stomachs = now.meals?.length ? new Map(now.meals.map(m => [m.target, mealTransform(m.count)])) : undefined
    const lifted = now.lifted?.length ? new Map(now.lifted.map(m => [m.index, m.height])) : undefined
    function drawTroop(art: UnitArt, d: number, frame: number, x: number, y: number, elevation: number, race: Race,
      team: Faction | typeof reinforced, target: number | undefined, age: number, pose: number) {
      if (!animate || age >= summonTicks) {
        drawBody(art, d, frame, x, y, elevation, race, team, pose, target)
        return
      }
      const index = Math.floor(Math.max(0, age) * materialize.length / summonTicks)
      const { u, v, size, feet } = summon
      const col = u + index * size, left = x - size / 2, top = snap(y) - feet
      actor(left, top, col, v, size, size, y, team)
      drawBody(art, d, frame, x, y, elevation, race, team, summonTransform(index), target)
      actor(left, top - elevation, col, v + size, size, size, y, team)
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
    function drawDeath(art: UnitArt, race: Race, team: Faction | typeof reinforced, x: number, y: number,
      facing: number, elevation: number, age: number, scatter: boolean) {
      if (age >= deathTicks) return
      const frame = Math.floor(age * deathFrames / deathTicks)
      if (scatter && !reducedMotion.matches) {
        // Land two thirds of the way through the fall, then fade at the landing point.
        const t = Math.min(1, age * 1.5 / deathTicks)
        x += 54 * t * Math.cos(facing)
        y += 54 * t * Math.sin(facing) * projection
        elevation += 104 * t * (1 - t)
      }
      drawBody(art, direction(facing), frame < 3 ? 0 : fallenFrame, x, y, elevation, race, team, deathTransform(frame, facing), undefined)
    }
    for (let i = 0; i < deaths.length; i += deathStride) {
      const age = now.tick - deaths[i + 3] + (idleSince !== undefined ? extraTicks : alpha)
      if (age >= deathTicks) continue
      const enemy = deaths[i + 2] === faction.enemy
      const index = i / deathStride
      const unit = now.deathUnits?.[index]
      const spec = unit === undefined ? undefined
        : enemy ? now.unitSpecs?.settlement[unit] : now.unitSpecs?.player[unit as UnitSlot]
      const art = spec && (spec.art ?? unitFor(spec.race, spec.id).art)
      const x = snap(view.cx + deaths[i]), y = view.cy + deaths[i + 1] * projection
      const facing = now.deathPoses?.[index * deathPoseStride] ?? Math.PI / 4
      const elevation = fallingElevation(now.deathPoses?.[index * deathPoseStride + 1] ?? 0, age)
      const team = deaths[i + 2] as Faction
      if (spec && art) {
        drawDeath(art, spec.race, spec.reinforced ? reinforced : team, x, y, facing, elevation, age, !!(deaths[i + 4] & fireballScatter))
      }
      if (effects && (deaths[i + 4] & 1)) {
        const burst = reducedMotion.matches ? 3 : Math.floor(age * blast.frames / deathTicks)
        actor(x - blast.size / 2, y - blast.feet, burst * blast.size, abilityY, blast.size, blast.size, y, untinted)
      }
    }
    for (let i = 0; i < guards.length; i++) {
      const current = guards[i]
      if (current.hp === 0) continue
      const prev = sameSession && (current.attackTick < 0 || current.runPhase >= 0) && current.spawnedAt === old.guards[i]?.spawnedAt
        ? old.guards[i] : current
      const defender = defenders[i] ??= { ...defenders[current.template!] }
      defender.creature = now.unitSpecs?.settlement[i] ?? defender.creature
      defender.x = snap(view.cx + prev.x + (current.x - prev.x) * alpha)
      const feet = view.cy + (prev.y + (current.y - prev.y) * alpha) * projection
      defender.y = snap(feet)
      const { x, y, creature } = defender
      const { id, race, powers, movement, faction: team } = creature
      const power = powers[current.powerIndex ?? 0]
      const elevation = unitElevation(movement, current.airborne) + (lifted?.get(i) ?? 0)
      if (combat && creature.art !== 'legendary' && power.shape === 'forwardCircle' && Math.sin(current.facing) < 0) drawStrike(current, current.attackTick, power, feet, team, powers.length > 1)
      const d = direction(current.facing)
      const art = creature.art ?? unitFor(race, id).art
      let frame = unitAnimationFrame(idleSince === undefined ? current
        : { ...current, attackTick: -1, runPhase: -1, idleTicks }, power)
      // The Judge's low rest pose kneels with folded wings through the exposed recovery.
      if (art === 'legendary' && race === 'humans' && !elevation && current.attackTick >= power.impactTick && frame === 0) frame = lyingFrame
      if (art === 'legendary' && race === 'demons' && current.runPhase >= 0 && idleSince === undefined) frame = Math.floor(current.runPhase / 3)
      if (!count && !elevation && !battlefield.guards[current.template ?? i].patrol && current.runPhase < 0 && current.attackTick < 0) {
        frame = relaxedFrame(frame, current.rest)
      }
      drawBody(art, d, frame, x, feet, elevation, race, team, stomachs?.get(i) ?? 0, -i - 1)
      if (art === 'legendary') aura(race, x, feet, elevation, current.runPhase, current.facing)
    }
    defenses?.drawSentries(view, now, (x, y, height, d, frame) =>
      drawBody('archer', d, frame, x, y, height, battlefield.race, untinted, sentryTransform, undefined))
    const airborne = now.airborne?.length ? new Set(now.airborne) : undefined
    for (let i = 0; i < count * stride; i += stride) {
      const id = data[i + 5] as UnitSlot
      const spec = now.unitSpecs?.player[id]
      const margin = spec?.art === 'legendary' ? depthMargin : troopMargin
      const feet = view.cy + position(i, 1) * projection
      const y = snap(feet)
      if (y < -margin || y >= view.h + margin) continue
      const center = view.cx + position(i, 0)
      const x = snap(center)
      if (x < -margin || x >= view.w + margin) continue
      const angle = data[i + 2]
      const race = spec?.race ?? battlefield.playerRace ?? 'humans'
      const power = spec?.powers[now.playerPowerIndices?.[i] ?? 0] ?? (id === troop.archer ? archer : infantry).attacks[0]
      const team = spec?.faction ?? faction.player
      const elevation = unitElevation(spec?.movement, airborne?.has(i))
      const swing = data[i + 4]
      const mixed = !!spec && spec.powers.length > 1
      if (combat && spec?.art !== 'legendary' && power.shape === 'forwardCircle') drawStrike({ x: data[i], y: data[i + 1], facing: angle }, swing, power, feet, team, mixed)
      const d = direction(angle)
      const art = spec?.art ?? unitFor(race, id).art
      const phase = data[i + 3]
      let frame = idleSince !== undefined
        ? unitAnimationFrame({ x: data[i], y: data[i + 1], attackTick: -1, runPhase: -1, idleTicks }, power)
        : swing < -1 ? Math.floor((now.tick + swing + 1) / 3) % 4
        : unitAnimationFrame({ x: data[i], y: data[i + 1], attackTick: swing, runPhase: phase, idleTicks: now.tick + phase }, power)
      const troopId = now.troopIds?.[i / stride]
      if (art === 'legendary' && race === 'humans' && !elevation && swing >= power.impactTick && frame === 0) frame = lyingFrame
      if (art === 'legendary' && race === 'demons' && phase >= 0 && idleSince === undefined) frame = Math.floor(phase / 3)
      if ((victory || now.awaitingRaid) && !elevation && phase < 0 && swing === -1 && troopId !== undefined) {
        frame = relaxedFrame(frame, now.rests?.[i / stride])
      }
      const born = troopId === undefined ? undefined : now.summonedAt?.get(troopId)
      drawTroop(art, d, frame, x, feet, elevation, race, spec?.reinforced ? reinforced : team, troopId,
        born === undefined ? Infinity : now.tick - born + alpha + extraTicks,
        stomachs?.get(-1 - i / stride) ?? 0)
      if (art === 'legendary') aura(race, x, feet, elevation, phase, angle)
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
      const stone = shot.projectile === 'boulder'
      const arc = stone ? 240 : Math.min(60, Math.hypot(dx, dy))
      const x = view.cx + shot.x + dx * t
      const groundY = view.cy + shot.y * projection + dy * t
      const sourceElevation = shot.sourceElevation ?? 0
      const lift = (shot.elevation ?? 0) - sourceElevation
      const height = 9 + sourceElevation + lift * t + arc * t * (1 - t)
      cast(Math.round(x) + castX(height), Math.round(groundY) + castY(height),
        stone ? shade.shell : shade.arrows[direction(Math.atan2(dy, dx))], Math.round(groundY))
      const dir = direction(Math.atan2(dy - lift + arc * (2 * t - 1), dx))
      if (stone) {
        actor(Math.round(x) - 10, Math.round(groundY - height) - 10, shot.flaming ? shellX : boulderX,
          shot.flaming ? towerY : abilityY, 20, 20, groundY, shot.faction)
      } else if (shot.projectile === 'spine') {
        actor(Math.round(x) - spineSize / 2, Math.round(groundY - height) - spineSize / 2,
          spineX + dir * spineSize, abilityY, spineSize, spineSize, groundY, shot.faction)
      } else if (shot.flaming) {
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
    for (const site of sites) {
      const { index, maxHp } = site
      const current = hp[index], life = lastHp[index]
      if (current !== life) barUntil[index] = current ? now.tick + healthBarTicks : 0
      if (!current || current > life || reducedMotion.matches) chippedAt[index] = -Infinity
      if (!current) continue
      const stage = damageStage(current, maxHp)
      if (!reducedMotion.matches && current < life
        && (now.tick - chippedAt[index] >= 10 || stage > damageStage(life, maxHp))) chippedAt[index] = now.tick
      drawing().drawSiteEffects(site, battlefield.race, now, stage, chippedAt[index], effects, reducedMotion.matches, siteEffect)
    }
    for (const effect of now.effects) {
      if (effect.kind === 'phoenix' || effect.kind === 'bloodSacrifice' || effect.kind === 'soulHarvest') continue
      const age = now.tick - effect.tick + extraTicks
      if (age >= effectTicks) continue
      const frame = reducedMotion.matches ? 1 : Math.floor(age * pulse.frames / effectTicks)
      const { u, v } = pulseTile(effect.kind, frame)
      const x = snap(view.cx + effect.x), y = view.cy + effect.y * projection
      const mark = effect.kind === 'expose'
      actor(x - pulse.size / 2, snap(y) - pulse.feet - (mark ? 12 : 0), u, abilityY + v, pulse.size, pulse.size, y, mark ? exposed : untinted,
        mark || effect.kind === 'rush' || effect.kind === 'cover' || effect.kind === 'disrupt' ? view.h + depthMargin : undefined)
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
      const playerPage = Number(race === 'demons')
      const starter = unitTextures[playerPage].starter && openingFrames[playerPage]
      const animated = country.wizard && shared.prepareWizard(time)
      if (country.wizard && (animated || starter)) {
        const { x, y, facing, frame, castPhase } = country.wizard
        const { width, height, feet, left, rows, shadowOffset, shadowRows } = wizardFrame
        const row = cy + y * projection
        const px = snap(cx + x) - left, py = snap(row) - feet
        // The opening sheet can appear before the battle labels load.
        if (now.wizardHp && drawing()) {
          shared.bars.push({ kind: 'unit', x: cx + x, bottom: row - wizardPoseHeight - 3, poseHeight: wizardPoseHeight,
            fraction: now.wizardHp / (now.wizardHealthLimit ?? wizardMaxHp), team: faction.player })
        }
        shadowStart -= 8
        if (!animated && starter) {
          const base = (playerPage + 1) * unitPageWidth
          write(instances, shadowStart, px, py + shadowOffset, base + starter.shadowU, starter.height, width, shadowRows, row, faction.player)
          actor(px, py, base + starter.wizardU, starter.height, width, height, row, faction.player)
        } else {
          close?.wizard(time)
          const u = wizardPage * unitPageWidth + facing * width
          write(instances, shadowStart, px, py + shadowOffset, u, rows * height + frame * shadowRows, width, shadowRows, row, faction.player)
          actor(px, py, u, frame * height, width, height, row, faction.player)
        }
        if (animated && animate && castPhase !== undefined) {
          // The last eraser frames contain only the starburst, centered at (16, 8).
          const source = wizardSourceView(facing)
          const tips = country.wizard.strideTips ?? standingTips
          const [tx, ty] = tips[(source + directions / 4) % directions]
          const burst = squash.length + Math.floor(castPhase * (vanishFrames - squash.length))
          actor(snap(px + (source === facing ? tx : width - tx)) - 16, snap(py + ty) - 8, atlasWidth - (directions - facing) * tile,
            vanishRow(burst), tile, tile, row, untinted)
        }
      }
      for (const unit of troops) {
        const x = snap(cx + unit.x), y = cy + unit.y * projection
        if (x < -depthMargin || x >= view.w + depthMargin || y < -depthMargin || y >= view.h + depthMargin) continue
        const troop = armyUnit(race, unit.slot)
        const { art, powers, movement } = unitFor(troop.race, troop.slot)
        const elevation = unitElevation(movement, art === 'legendary')
        const team = now.unitSpecs?.player[unit.slot]?.reinforced ? reinforced : faction.player
        if (unit.erased !== undefined) {
          const age = Math.max(0, time - unit.erased) / stepMs
          if (unit.blastAngle !== undefined) drawDeath(art, troop.race, team, x, y, unit.blastAngle, elevation, age, true)
          else vanish(x, y, unit.facing, age, elevation, troop.race, art)
          continue
        }
        const age = (time - unit.born) / stepMs
        const frame = unitAnimationFrame({ x: unit.x, y: unit.y, attackTick: -1, runPhase: unit.phase, idleTicks: Math.floor(age) }, powers[0])
        const pose = relaxedFrame(frame, unit.rest)
        drawTroop(art, unit.facing, pose, x, y, elevation, troop.race, team, unit.slot + 1, age, 0)
        if (art === 'legendary') aura(troop.race, x, y, elevation, unit.phase, unit.facing * 2 * Math.PI / directions)
      }
    }
    lastHp = hp
    if (sites.length || now.civilians?.length) {
      drawing().drawSupport(battlefield, now, sites, towers, defenders, reducedMotion.matches, sprite, emblem, shared.bars, view, old, alpha,
        (d, frame, x, feet, pose) => drawBody('civilian', d, frame, snap(x), feet, 0, battlefield.race, untinted, pose, 0))
    }
    for (const heal of now.unitHeals ?? []) {
      if (now.tick - heal.tick + extraTicks < effectTicks) {
        emblem(Math.round(view.cx + heal.x), Math.round(view.cy + heal.y * projection) - 25, 'hospital')
      }
    }
    defenses?.health((x, bottom, fraction) => {
      shared.bars.push({ kind: 'wall', x, bottom, fraction, team: faction.enemy })
    })
    for (let i = 0; i < guards.length; i++) {
      const state = guards[i]
      if (!state.hp) continue
      const { powers } = defenders[i].creature
      const power = powers[state.powerIndex ?? 0]
      if (defenders[i].creature.art !== 'legendary' && power.shape === 'forwardCircle' && Math.sin(state.facing) >= 0) {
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
      const race = spec?.race ?? battlefield.playerRace ?? 'humans'
      const art = spec?.art ?? unitFor(race, id).art
      const height = fieldHeight(race, art)
      const elevation = unitElevation(spec?.movement, airborne?.has(offset))
      shared.bars.push({ kind: 'unit', x: view.cx + position(offset, 0),
        bottom: view.cy + position(offset, 1) * projection - elevation - unitTop(height),
        fraction, team: spec?.faction ?? faction.player, poseHeight: height })
    }
    if (sites.length || guards.length) {
      drawing().drawHealth(now, sites, defenders, barUntil, shared.bars, hoveredSite, lifted)
    }
    if (sites.length || now.effects.length || now.magic?.length || now.worldMagic?.length || now.colossi?.length || now.meals?.length || now.siteEffects?.length) {
      drawing().drawMagic(view, now, sites, alpha, extraTicks, reducedMotion.matches, effects, shared.labels, shared.upperRight, country?.origin)
    }
    if (numbers && idleSince === undefined && now.damage.length) shared.hits.push({ view, damage: now.damage, time: now.tick + alpha })

    shared.layers.push({ id, race: battlefield.race, sheet: page, mountains: map?.mountains, guards, instances, shadowStart, structureShadowStart, terrainStart: scenery,
      sceneryStart, profileEnd, siteStart, defenseEnd, overlayStart, end: used, siteTargets, staged, countryStart, feet: feetBuffer, targets: actorTargets, count: queued })
  }

  function paint({ layers, upload, offsets, actors, end, total, runs }: SceneFrame, outer: Float32Array | undefined) {
    const terrainChanged = terrainInstances !== outer
    terrainInstances = outer
    if (!total && !outer?.length) return
    if (total) gl.bufferData(gl.ARRAY_BUFFER, upload, gl.STREAM_DRAW, 0, total)
    function batch(start: number, end: number, draw: typeof drawBatch) {
      if (start === end) return
      if (shared.close?.overflow) shared.close.draw(upload, start, end, draw)
      else draw(start, end)
    }
    function pass(start: 'shadowStart' | 'terrainStart' | 'sceneryStart' | 'overlayStart',
      stop: 'terrainStart' | 'sceneryStart' | 'overlayStart' | 'end') {
      for (let i = 0; i < layers.length; i++) {
        const layer = layers[i]
        if (layer[start] === layer[stop]) continue
        shared.setSheet(layer.sheet)
        const from = offsets[i] + layer[start], to = offsets[i] + layer[stop]
        if (start === 'sceneryStart') {
          const left = offsets[i] + layer.siteStart, right = offsets[i] + layer.defenseEnd
          const propsEnd = offsets[i] + layer.profileEnd
          batch(from, propsEnd, drawProfiles)
          batch(propsEnd, left, drawBatch)
          batch(left, right, drawDefenses)
          batch(right, to, drawProfiles)
        } else batch(from, to, drawBatch)
      }
    }
    function actorsPass() {
      let start = actors
      shared.setSheet(layers[0].sheet)
      for (let i = 0; i < runs.length; i += 2) {
        batch(start, runs[i], drawBatch)
        start = runs[i]
        shared.setSheet(layers[runs[i + 1]].sheet)
      }
      batch(start, end, drawBatch)
    }
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.uniform1i(terrainDepth, 1)
    if (outer?.length) {
      gl.bindBuffer(gl.ARRAY_BUFFER, shared.terrainBuffer)
      if (terrainChanged) gl.bufferData(gl.ARRAY_BUFFER, outer, gl.STATIC_DRAW)
      drawBatch(0, outer.length)
      gl.bindBuffer(gl.ARRAY_BUFFER, shared.dynamicBuffer)
    }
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
    batch(end, total, drawBatch)
  }
  const needsGroundFrame = () => !shared.atlasTerrain && (groundChanged || !!(map && plain))
  return { clear, resize, pan, draw, overlay, pick, needsGroundFrame }
}
