import { biomeFor } from './content/biomes.ts'
import { buildingCatalogs } from './content/buildings.ts'
import { grounds } from './content/ground.ts'
import { materialAt } from './content/materials.ts'
import { races, type Race } from './content/races.ts'
import { adjustDebugPoints, armyFor, openingMilestones, plans, siegeRecruit, victoryPoints, type Rewards } from './progression.ts'
import { lazy, LoadError } from './lazy.ts'
import type { createWarmUp, Calm } from './warm-up.ts'
import type { WorldMap } from './campaign.ts'
import type { DebugWindow } from './debug.ts'
import type { bindGameMenu } from './game-menu.ts'
import { CampaignConflict, freshCampaign, openCampaign, UnsupportedCampaignSave } from './campaign-save.ts'
import { bindNotifications } from './notifications.ts'
import { moatGeometry, overlapsWater, protectedGround } from './fort.ts'
import { drawHint, eraserHint, onboardingHint, needsBattleUi } from './battle-objectives.ts'
import type { HandbookSubject } from './handbook.ts'
import type { bindSpells } from './later-battle-ui.ts'
import { lessonPhase, onboardingControls, restoreOnboardings, saveOnboardings, type Lesson } from './onboarding.ts'
import { demoTroops, drawGoal, eraseGoal, legacyLineDrawn } from './lesson.ts'
import { portrait, type Portraits } from './roster.ts'
import { defenderUnit } from './content/creatures.ts'
import { unitCatalogs, unitFor } from './content/units.ts'
import { armyPicker, bindHotbar } from './input/hotbar.ts'
import { capitalSite, latestLayout, type Location } from './generation/campaign-base.ts'
import { firstBattle, worldVersion } from './generation/opening-level.ts'
import { obstruction } from './terrain.ts'
import { bindBrush, type BrushPreview } from './input/brush.ts'
import { bindBattleAudio } from './battle-audio.ts'
import { groundCenter, obstacleRow } from './rendering/landscape-layout.ts'
import { holdGround, prepareGround } from './rendering/grounds.ts'
import { createScene } from './rendering/scene.ts'
import { loadSheet, loadUnits } from './rendering/sheets.ts'
import { resolveBattleInput, type BattleInput } from './simulation/battle-input.ts'
import { bindSimulation } from './simulation/worker-client.ts'
import { isClearing, needsDefenses, type GameCommand } from './simulation/worker-protocol.ts'
import { isVictory, levelViewport, pursuitRadius, radius, siteFootprint, siteSpec, stepMs, type GameSnapshot, type Level, type Point, type Tool, type View } from './world.ts'

const error = document.querySelector<HTMLElement>('#error')!
// Another attempt can clear a failed load. Any other error stays until the page reloads.
let failedLoad = false
function report(reason: Error | string, retry?: () => void) {
  const retryable = reason instanceof LoadError
  if (retryable && !error.hidden && !failedLoad) return
  failedLoad = retryable
  error.querySelector('#error-message')!.textContent = reason instanceof Error ? reason.message : reason
  const retryButton = error.querySelector<HTMLButtonElement>('#retry-battle')!
  retryButton.onclick = retry ?? null
  retryButton.hidden = !retry
  error.hidden = false
  if (retry) retryButton.focus()
}
function hideFailedLoad() {
  if (!failedLoad) return
  failedLoad = false
  error.hidden = true
}

function newSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0]
}

window.addEventListener('error', event => report(event.message))
window.addEventListener('unhandledrejection', ({ reason }) => report(reason instanceof Error ? reason : String(reason)))

let pageAway = false
let workerPaused: boolean | undefined
window.addEventListener('pagehide', () => {
  pageAway = true
  syncBattlePause()
})
window.addEventListener('pageshow', () => {
  pageAway = false
  syncBattlePause()
})

const notification = document.querySelector<HTMLElement>('#notification')!
const notices = bindNotifications(notification)
const savedMessage = 'Campaign saved.'

function showSaveStatus(message: string, state: 'pending' | 'saved' | 'error') {
  for (const notice of document.querySelectorAll<HTMLElement>('[data-save-status]')) {
    notice.dataset.state = state
    notice.textContent = message
  }
}

function temporaryCampaign(seed: number) {
  try {
    return freshCampaign(seed, legacyLineDrawn())
  } catch (error) {
    console.warn('Cannot read legacy lesson progress for the temporary session.', { error })
    return freshCampaign(seed, false)
  }
}

const seed = newSeed()
const campaignStore = await openCampaign(seed).catch(error => {
  console.error('Cannot open campaign progress.', { error })
  showSaveStatus(error instanceof UnsupportedCampaignSave
    ? error.message : 'Campaign saves are unavailable. This session’s progress will be lost on reload.', 'error')
})
if (campaignStore?.status === 'invalid') {
  console.error('Cannot read campaign progress.', { error: campaignStore.error })
  showSaveStatus('The saved campaign is unreadable. This session is temporary. Use Reset all progress to start over.', 'error')
}
const storage = campaignStore?.status === 'ready' ? campaignStore : undefined
const progress = storage?.progress ?? temporaryCampaign(seed)
let unavailableArena = storage?.arenaUnavailable
function showUnavailableArena() {
  showSaveStatus('The saved defender is unavailable. Drawing at a settlement will replace this checkpoint.', 'error')
}
if (unavailableArena) {
  console.warn('Cannot resume the saved battlefield.', { error: unavailableArena })
  showUnavailableArena()
}

let rewards: Rewards = progress.rewards
let openingMilestone = progress.openingMilestone
let upgradePoints = progress.points
const loadKingdom = lazy('campaign layout', async () =>
  (await import('./generation/campaign.ts')).createKingdom(progress.seed, progress))
const existingKingdom = progress.owned.length || progress.battle?.col || progress.battle?.row
  ? await loadKingdom() : undefined
const kingdom = existingKingdom ?? { seed: progress.seed, capital: capitalSite(progress.seed) }
function restoreSite({ col, row }: Pick<Location, 'col' | 'row'>): Location {
  const restored = existingKingdom ? existingKingdom.at(col, row) : col === 0 && row === 0 ? kingdom.capital : undefined
  if (!restored) throw new Error(`The saved settlement at ${col},${row} is missing from this campaign layout.`)
  return restored
}
const owned = new Map(progress.owned.map(coordinates => {
  const site = restoreSite(coordinates)
  return [site.id, site]
}))
let lastVictory = progress.lastVictory && restoreSite(progress.lastVictory)
let site = progress.battle && !unavailableArena ? restoreSite(progress.battle) : lastVictory ?? kingdom.capital
let checkpointSite = progress.battle && !unavailableArena ? site : null
// The build supplies the hashed module path for retries after a failed import.
declare const __SWARMOLISH_LEVEL_CHUNK__: string
let levelImportFailures = 0
const loadLevels = lazy('battlefield generator', () => {
  const path = typeof __SWARMOLISH_LEVEL_CHUNK__ === 'string' ? __SWARMOLISH_LEVEL_CHUNK__ : './generation/level.ts'
  const loading: Promise<typeof import('./generation/level.ts')> = levelImportFailures
    ? import(/* @vite-ignore */ path + '?retry=' + levelImportFailures)
    : import('./generation/level.ts')
  return loading.catch(reason => {
    levelImportFailures++
    throw reason
  })
})

// Keep the painted ground for recently visited settlements.
const battles = new Map<number, Level>()
const restoredLayouts = new Map<number, Level>()
async function battleAt(destination: Location, beforeDispatch?: () => void): Promise<Level> {
  const { id } = destination
  const cached = restoredLayouts.get(id) ?? battles.get(id)
  if (cached) return cached
  const world = id === 0 ? undefined : await loadKingdom()
  beforeDispatch?.()
  const next = world ? await world.district(destination) : firstBattle(progress.seed)
  if (battles.size >= 8) battles.delete(battles.keys().next().value!)
  battles.set(id, next)
  return next
}
let activeBattle: { siteId: number, arena: Level, recorded?: Level, siegeLoan?: ReturnType<typeof siegeRecruit> } | undefined =
  storage?.arena && { siteId: site.id, arena: storage.arena, siegeLoan: storage.siegeLoan }

let simulation: ReturnType<typeof bindSimulation>
function startSimulation() {
  if (simulation) return simulation
  const worker = new Worker(new URL('./simulation/worker.ts', import.meta.url), { type: 'module' })
  return simulation = bindSimulation(worker, receive, event => {
    report(event.message || 'The simulation worker failed to start. Reload the page to try again.')
  })
}
// A failure here is repeated, and shown, when the player needs the result.
const warnInAdvance = (reason: unknown) => console.warn('Cannot prepare a screen in advance.', { reason })
const campaign = document.querySelector<HTMLElement>('#campaign')!
const gear = document.querySelector<HTMLButtonElement>('#gear')!
let map: WorldMap | undefined
const mapScreen = lazy('map controls', async () => {
  const { bindCampaign } = await import('./campaign.ts')
  map = bindCampaign(kingdom.capital, owned, progress.playerColor, () => level, moveCamera, () => stop(), report, completeLesson)
  map.setControls(controls)
  return map
})
const worldMap = lazy('world map', async () => {
  const [atlas, world] = await Promise.all([mapScreen(), loadKingdom()])
  atlas.connect(world)
  if (roaming && !owned.has(site.id)) void world.approach(site, level).catch(warnInAdvance)
  return atlas
})
const upgradesScreen = lazy('upgrades', () => import('./victory.ts'))
const handbookScreen = lazy('field handbook', () => import('./handbook.ts'))
const laterBattleUi = lazy('battle controls and guidance', () => import('./later-battle-ui.ts'))
const recruitJobs = lazy('recruit descriptions', () => import('./content/unit-jobs.ts'))

const canvas = document.querySelector<HTMLElement>('#game')!
const actors = document.querySelector<HTMLCanvasElement>('#actors')!
const groundCanvas = document.querySelector<HTMLCanvasElement>('#ground')!
let scene: ReturnType<typeof createScene>
const audio = bindBattleAudio()
const startGround = holdGround()
let preloadAudio = true
const battleTitle = document.querySelector('#menu-title')!
const menu = document.querySelector<HTMLDialogElement>('#menu')!
const menuBody = document.querySelector<HTMLElement>('#menu-body')!
const menuStatus = document.querySelector<HTMLElement>('#menu-load')!
const confirmation = document.querySelector<HTMLDialogElement>('#reset-confirmation')!
let gameMenu: ReturnType<typeof bindGameMenu> | undefined
const menuScreen = lazy('game menu', async () => {
  const { bindGameMenu } = await import('./game-menu.ts')
  const eraseProgress = campaignStore ? async () => {
    // A battle still waiting for its art could save over the reset.
    cancelRequest()
    const seed = newSeed()
    await campaignStore.reset(seed === kingdom.seed ? (seed + 1) >>> 0 : seed)
    location.reload()
  } : undefined
  return gameMenu = bindGameMenu(menuBody, confirmation, audio.bindMute, () => {
    menu.close()
    handbook.close()
    picker.close()
    training.close()
    changeArmy(race === 'demons' ? 'humans' : 'demons')
  }, eraseProgress, () => pending, setLesson)
})
const training = document.querySelector<HTMLDialogElement>('#training')!
const picker = document.querySelector<HTMLDialogElement>('#army-picker')!
const handbook = document.querySelector<HTMLDialogElement>('#handbook')!
const handbookStatus = document.querySelector<HTMLElement>('#handbook-status')!
const handbookEntry = document.querySelector<HTMLElement>('#handbook-entry')!
const hint = document.querySelector<HTMLElement>('#hint')!
const action = document.querySelector<HTMLElement>('#action')!
const signal = document.querySelector<HTMLCanvasElement>('#signal')!
const objective = document.querySelector('#objective')!
const approaches = new Map<number, Level>()
let roaming = false
let queuedStroke: GameCommand[] | undefined
function send(cmd: GameCommand) {
  if (queuedStroke) {
    if (cmd.type === 'load' || cmd.type === 'pause' || cmd.type === 'zoom-out') {
      queuedStroke = undefined
      if (selected !== undefined) simulation.send({ type: 'select', tool: selected })
    } else if (cmd.type === 'down' || cmd.type === 'move' || cmd.type === 'up' || cmd.type === 'stop' || cmd.type === 'select') {
      queuedStroke.push(cmd)
      return
    }
  }
  simulation.send(cmd)
}

let spells: ReturnType<typeof bindSpells> | undefined
let race: Race = progress.race ?? 'demons'
let army: ReturnType<typeof armyFor>
let battlePortraits: Portraits
let battleScenery: ImageBitmap
let selected: Tool | undefined
let pending = restoreOnboardings(progress)
let lineDrawn = false
let drawnTroops = 0
let erasedTroops = 0
let eraserReady = false
let returnToDrawing = false

function lessonControls() {
  return onboardingControls(pending, owned.size, upgradePoints, eraserReady)
}

let controls = lessonControls()
const upgrades = document.querySelector<HTMLButtonElement>('#upgrades')!

const hotbar = bindHotbar(tool => {
  selected = tool
  if (tool !== undefined && tool !== 'eraser') returnToDrawing = false
  canvas.classList.toggle('empty', tool === undefined)
  if (tool === undefined || !controls.attack) stop()
  if (tool !== undefined) send({ type: 'select', tool })
  showObjectives()
  refresh()
}, () => stop(), tool => openHandbook({ kind: 'tool', tool }), () => completeLesson('switch'))

let level: Level
let requested: AbortController | undefined

function cancelRequest() {
  requested?.abort()
  requested = undefined
}

function beginRequest() {
  cancelRequest()
  return requested = new AbortController()
}
let view: View
let sessionId = 0
let previous: GameSnapshot | undefined
let current: GameSnapshot | undefined
let battleUi: Awaited<ReturnType<typeof laterBattleUi>> | undefined
let received = 0
let drawn = false
let handbookRequest = 0
let answerHandbook: ((snapshot: GameSnapshot) => void) | undefined
const touched = new Set<number>()
let playing = true
let nearby: Location | undefined = site
let entering: { destination: Location } | undefined
let changing = 0
let idleSince: number | undefined
let screenView: View
let playerSheet: Awaited<ReturnType<typeof loadUnits>>
const earlyWheels: WheelEvent[] = []

let transition: { elapsed: number, last: number } | undefined

function finishStep(key: Lesson) {
  pending = { ...pending, [key]: false }
  if (controls.step !== key || transition) return updateOnboarding()
  const { attack } = lessonControls()
  if (controls.attack !== attack) {
    stop()
    controls = { ...controls, attack }
    map?.setControls(controls)
  }
  transition = { elapsed: 0, last: 0 }
  brushes.classList.remove('teach-eraser', 'teach-soldier')
  upgrades.classList.remove('teaching')
}

function advanceLesson(time: number) {
  if (!transition) return
  const active = !worldPaused() && !picker.open
  const previous = lessonPhase(transition.elapsed)
  if (active && transition.last) transition.elapsed += Math.min(64, time - transition.last)
  transition.last = active ? time : 0
  const phase = lessonPhase(transition.elapsed)
  if (phase === previous) return
  if (phase === 'fold') hint.classList.add('folded')
  if (phase === 'reveal') {
    showObjectives()
    hint.classList.remove('folded')
  }
  if (phase === 'active') {
    transition = undefined
    updateOnboarding()
  }
}

function updateOnboarding() {
  if (transition) return
  if (!pending.erase || pending.draw) eraserReady = false
  const next = lessonControls()
  if (controls.attack !== next.attack) stop()
  controls = next
  upgrades.disabled = !controls.upgrade
  if (upgrades.disabled && training.open) training.close()
  map?.setControls(controls)
  hotbar.allowTools({ switch: controls.switch, erase: !pending.erase || eraserReady })
  if (level) showObjectives()
  startRaid()
}

const brushes = document.querySelector<HTMLElement>('#brushes')!
const raidAssets = lazy('Peasant raid', async () => {
  const [peasants] = await Promise.all([loadUnits('humans', true), simulation.prepareDefenses()])
  while (requested || !scene.prepareUnits(peasants)) await new Promise(requestAnimationFrame)
  scene.setUnits(peasants)
})
let raidReady = false
let raidSent = false

function startRaid() {
  if (!raidReady || raidSent || workerPaused || !current?.awaitingRaid || pending.draw || pending.erase || transition || campaign.hidden) return
  if (!approaches.has(site.id)) {
    if (!queuedStroke) extendBattle()
    return
  }
  raidSent = true
  send({ type: 'raid', view: screenView })
}

function prepareRaid() {
  hideFailedLoad()
  void raidAssets().then(() => {
    raidReady = true
    startRaid()
  }).catch(reason => report(reason, prepareRaid))
}

function countErased(count: number) {
  if (transition || !eraserReady || !count) return
  erasedTroops += count
  if (erasedTroops < eraseGoal) return showObjectives()
  erasedTroops = eraseGoal
  showObjectives()
  returnToDrawing = selected === 'eraser'
  completeLesson('erase')
}

function checkLessons(frame: GameSnapshot) {
  if (transition || queuedStroke || battleBlocked() || entering || nearby?.id !== site.id) return
  const strays = map?.strays.troops ?? []
  const count = frame.count + strays.reduce((n, troop) => n + Number(troop.erased === undefined), 0)
  if (pending.draw) {
    if (count !== drawnTroops) {
      drawnTroops = count
      showObjectives()
    }
    if (lineDrawn && count >= drawGoal) {
      eraserReady = pending.erase && controls.attack && !owned.has(site.id)
      return completeLesson('draw')
    }
  }
  const ready = !pending.draw && pending.erase && controls.attack && count > 0 && !owned.has(site.id)
  if (ready !== eraserReady) {
    eraserReady = ready
    updateOnboarding()
  }
}

function setLesson(key: Lesson, enabled: boolean) {
  if (pending[key] === enabled) return
  transition = undefined
  hint.classList.remove('folded')
  if (key === 'erase') erasedTroops = 0
  if (key === 'draw') lineDrawn = false
  pending = { ...pending, [key]: enabled }
  updateOnboarding()
  saveProgress(checkpointSite)
}

function completeLesson(key: Lesson) {
  if (transition || controls.step !== key) return
  finishStep(key)
  saveProgress(checkpointSite)
}

function local(point: Point) {
  const margin = roaming ? pursuitRadius : 0
  return Math.abs(point.x) <= level.width / 2 + margin && Math.abs(point.y) <= level.height / 2 + margin
}

// Preserve the order and spacing of a stroke while the planner samples the surrounding land.
function extendBattle() {
  const queue: GameCommand[] = []
  queuedStroke = queue
  const destination = site, arena = level
  void loadKingdom().then(world => world.approach(destination, arena)).then(field => {
    if (queuedStroke !== queue) return
    queuedStroke = undefined
    approaches.set(destination.id, { ...arena, ...field })
    send({ type: 'expand', field })
    for (const command of queue) send(command)
    if (!campaign.hidden) sizeField()
    startRaid()
    refresh()
  }).catch(reason => {
    if (queuedStroke === queue) queuedStroke = undefined
    report(reason, current?.awaitingRaid ? prepareRaid : undefined)
  })
}

function footprint(): number {
  return selected === undefined || selected === 'eraser' ? radius : unitFor(army.playerRace, selected).body.radius
}

function trainingBucket(ticks: number | undefined): number | undefined {
  return ticks !== undefined && ticks > 0 ? Math.ceil(ticks * (stepMs / 1000)) : ticks
}

function preview({ x, y }: Point): BrushPreview {
  if (selected === 'eraser') return 'Erase'
  if (!local({ x, y })) return ''
  const size = footprint()
  const field = roaming ? approaches.get(site.id) ?? level : level
  const blocked = obstruction(field, x, y, size)
  if (roaming && blocked === 'edge' && field === level) return ''
  if (blocked) return (blocked === 'edge' ? undefined : grounds[blocked].brushHint) ?? 'Draw on open ground'
  const touches = (point: Point, targetRadius: number) => (point.x - x) ** 2 + (point.y - y) ** 2 < (targetRadius + size) ** 2
  const siteIndex = [...level.buildings, ...level.towers].findIndex((p, i) => current?.hp[i] !== 0 && touches(p, siteFootprint(p, siteSpec(level, i)).radius))
  if (siteIndex >= 0) {
    const building = siteSpec(level, siteIndex).name
    const protectedSite = level.fort?.keep === siteIndex
    const reserve = siteIndex < level.buildings.length ? -1 : level.guards.findIndex(home => home.reserveFor === siteIndex - level.buildings.length)
    if (reserve < 0) return building + (protectedSite ? ' · Draw outside' : ' · Draw nearby')
    const name = defenderUnit(level.guards[reserve].creature, level.race).name
    const bucket = trainingBucket(current?.training[reserve])
    const state = bucket === undefined ? 'training' : bucket === -1 ? 'exit blocked'
      : bucket === 0 ? 'deployed' : `${bucket}s left`
    return { action: `${building} · ${name} · ${state}`, reserve }
  }
  if (current) {
    const index = current.guards.findIndex((guard, i) => guard.hp && !guard.airborne && touches(guard, level.guards[i].creature.body.radius))
    if (index >= 0) return defenderUnit(level.guards[index].creature, level.race).name + ' · Draw nearby'
  }
  const { fort } = level
  if (fort) {
    const moat = moatGeometry(fort, level.buildings[fort.keep])
    if (moat && overlapsWater(moat, x, y, size)) {
      return grounds[biomeFor(level.biome).landscape.liquid].brushHint ?? 'Draw on open ground'
    }
    if (current?.hp[fort.keep] !== 0 && protectedGround(level, x, y, size)) return 'Draw outside'
  }
  return ''
}

function worldPaused() {
  return !sessionId || pageAway || document.hidden || !document.hasFocus()
    || !!changing || menu.open || confirmation.open || training.open || handbook.open
}

function battleUnavailable() {
  return !playing || worldPaused()
}

function battleBlocked() {
  return battleUnavailable() || picker.open
}

function pauseBattle(request: number | undefined, troop?: number) {
  if (!workerPaused) {
    workerPaused = true
    stop()
    audio.stop()
  }
  send({ type: 'pause', request, troop })
}

function syncBattlePause() {
  if (workerPaused === undefined) return
  const paused = battleBlocked() || nearby?.id !== site.id
  if (paused === workerPaused) return
  if (paused) pauseBattle(undefined)
  else {
    workerPaused = false
    send({ type: 'resume' })
    startRaid()
  }
}

function openHandbook(subject: HandbookSubject) {
  if (!current || battleUnavailable()) return
  const battle = sessionId
  const context = { level, army }
  const request = ++handbookRequest
  handbookEntry.replaceChildren()
  handbookStatus.textContent = 'Loading entry…'
  const answer = new Promise<GameSnapshot>(resolve => { answerHandbook = resolve })
  handbook.showModal()
  pauseBattle(request, subject.kind === 'troop' ? subject.id : undefined)

  const stillOpen = () => handbook.open && sessionId === battle && handbookRequest === request
  void Promise.all([handbookScreen(), answer]).then(([{ renderHandbook, contextualDamageRows }, snapshot]) => {
    if (!stillOpen()) return
    renderHandbook(handbookEntry, subject, { ...context, snapshot }, contextualDamageRows)
    handbookStatus.textContent = ''
  }, reason => {
    if (!stillOpen()) return
    console.error('Cannot load the handbook entry.', { reason })
    handbookStatus.textContent = 'Could not load the entry. Close the handbook and try again.'
  })
}

canvas.oncontextmenu = event => {
  if (!current || !drawn || battleBlocked() || (event instanceof PointerEvent && event.pointerType === 'touch')) return
  const { left, top, width, height } = actors.getBoundingClientRect()
  const subject = scene.inspect((event.clientX - left) * actors.width / width, (event.clientY - top) * actors.height / height)
  if (subject) openHandbook(subject)
}

let lastLocal: boolean | undefined
function brushCommand(cmd: GameCommand) {
  if (cmd.type === 'stop') {
    lastLocal = undefined
    map?.strays.stop()
    send(cmd)
    return
  }
  if (cmd.type !== 'down' && cmd.type !== 'move' && cmd.type !== 'up') return
  const inside = controls.attack && local(cmd) && nearby?.id === site.id && !owned.has(site.id)
  if (cmd.type !== 'down' && lastLocal === undefined) return
  const point = lastLocal !== inside && cmd.type === 'move' ? { ...cmd, type: 'down' as const } : cmd
  if (lastLocal !== inside) {
    if (lastLocal) send({ type: 'stop' })
    else map?.strays.stop()
  }
  lastLocal = cmd.type === 'up' ? undefined : inside
  if (inside || selected === 'eraser') {
    if (point.type === 'down' && inside && selected !== 'eraser') {
      touched.add(site.id)
      if (checkpointSite?.id !== site.id) checkpoint()
    }
    if (roaming && inside && selected !== 'eraser' && !queuedStroke && !approaches.has(site.id) &&
      (Math.abs(point.x) + footprint() > level.width / 2 || Math.abs(point.y) + footprint() > level.height / 2)) {
      extendBattle()
    }
    send(point)
  }
  if (!inside || selected === 'eraser') {
    if (controls.attack && selected !== 'eraser' && local(point) && preview(point)) return
    const erased = map?.strays.sample({ type: point.type, x: point.x + site.x, y: point.y + site.y }, selected)
    if (erased) countErased(erased)
  }
}

const { stop, refresh, moved, hoveredReserve } = bindBrush(canvas,
  () => battleBlocked() || !current || !!entering || selected === undefined,
  () => screenView, preview, footprint, brushCommand, () => { lineDrawn = true })
canvas.addEventListener('wheel', event => {
  if (!campaign.hidden) return
  event.preventDefault()
  if (controls.zoom) earlyWheels.push(event)
}, { passive: false })

const development = import.meta.env.DEV && import.meta.env.VITE_DEBUG !== 'false'
let debug: DebugWindow | undefined
const debugWindow = lazy('debug window', async () => {
  const [{ bindDebug }, { generateLevel }] = await Promise.all([import('./debug.ts'), loadLevels()])
  debug = bindDebug(development, {
    getLevel: () => level, jump: number => load(generateLevel(level.seed, number)), replay: reset,
    regenerate: () => load(generateLevel(newSeed(), level.number)),
    change: setting => load(generateLevel(level.seed, level.number, setting)),
    win: () => send({ type: 'settle' }), lose: reset,
    adjustPoints: delta => {
      upgradePoints = adjustDebugPoints(upgradePoints, delta)
      saveProgress(checkpointSite)
      showPoints()
      updateOnboarding()
    },
  })
  debug.showPoints(upgradePoints)
  debug.showBattle(level)
  return debug
})

let warmUp: ReturnType<typeof createWarmUp> | undefined
const background = lazy('background preparation', async () => {
  const { createWarmUp } = await import('./warm-up.ts')
  return warmUp = createWarmUp({
    currentArt: async () => { if (race) await loadPortraits(race) },
    laterScreens: [armyPicker, upgradesScreen, handbookScreen, ...development ? [debugWindow] : []],
    victoryMap: worldMap,
    nextBattle: async calm => {
      if (current?.awaitingRaid) await raidAssets()
      const world = await loadKingdom()
      const next = world.frontier(new Map(owned).set(site.id, site)).values().next().value
      if (next && race) {
        await calm()
        await prepareBattle(await battleAt(next), race, calm)
      }
    },
    laterArt: () => loadSheet('demons'),
    extras: [audio.prepare, menuScreen],
  }, warnInAdvance)
})

async function loadPortraits(faction: Race): Promise<Portraits> {
  return { race: faction, bitmap: await loadSheet(`${faction}-portraits`), starter: false }
}

async function battleArt(next: Level, faction: Race, equipped: Rewards, calm: Calm) {
  const { id, race: defender, biome } = kingdom.capital
  const openingArena = next === battles.get(id) || (activeBattle?.siteId === id && next === activeBattle.arena)
  const starter = openingArena && !equipped.length
  const openingScenery = starter && next.race === defender && !needsDefenses(next)
    && obstacleRow(next.biome) === obstacleRow(biome)
    && next.buildings.every(({ buildingId, material }) => buildingCatalogs[defender].strongholds.hut
      .some(spec => spec.contentId === buildingId && materialAt(spec.materialSchedule, 1) === material))
  const scenery = loadSheet(openingScenery ? 'first' : next.race)
  const attacker = loadUnits(faction, starter)
  const units = Promise.all([
    attacker,
    next.guards.length && !isClearing(next) && next.race !== faction ? loadUnits(next.race, false) : undefined,
  ]).then(([player, enemy]) => enemy ? [player, enemy] : [player])
  const portraits = starter ? attacker.then(({ bitmap }): Portraits => ({
    race: faction, bitmap, starter: true,
  })) : loadPortraits(faction)
  const laterUi = needsBattleUi(next, faction, equipped) ? laterBattleUi() : undefined
  const jobs = equipped.some(reward => reward.kind === 'unit') ? recruitJobs() : undefined

  let preparing = true
  const prepareScenery = scenery.then(async sheet => {
    while (preparing) {
      await calm()
      if (!preparing) break
      scene ??= createScene(actors, groundCanvas)
      if (scene.prepareSheet(sheet)) break
    }
    return sheet
  })
  const prepareUnits = Promise.all([prepareScenery, units]).then(async ([, pages]) => {
    for (const page of pages) {
      while (preparing) {
        await calm()
        if (!preparing || scene.prepareUnits(page)) break
      }
    }
    return pages
  })
  try {
    const [prepared, pages, icons, ui, descriptions] = await Promise.all([prepareScenery, prepareUnits, portraits, laterUi, jobs])
    return { scenery: prepared, units: pages, portraits: icons, ui, descriptions }
  } finally {
    preparing = false
  }
}

async function prepareBattle(next: Level, faction: Race, calm: Calm): Promise<void> {
  const ground = prepareGround(next).catch(warnInAdvance)
  const art = battleArt(next, faction, rewards, calm)
  try {
    await Promise.all([art, needsDefenses(next) && startSimulation().prepareDefenses(), ground])
  } catch (reason) {
    // This pass has one calm-frame continuation. Finish pending art before the next step can use it.
    await Promise.allSettled([art])
    throw reason
  }
}

function sizeField() {
  const { cx, cy } = groundCenter(level)
  const frame = roaming && map && !campaign.hidden && approaches.has(site.id) ? map.battleWindow(site) : { cx, cy, w: 2 * cx, h: 2 * cy }
  if (drawn && frame.cx === view.cx && frame.cy === view.cy && frame.w === view.w && frame.h === view.h && !campaign.hidden) return
  view = frame
  scene.resize(view, level)
  map?.projectBattle(site, view, { cx, cy })
}

function updateHintVisibility() {
  hint.classList.toggle('playing', !hint.classList.contains('onboarding') && (nearby?.id !== site.id || owned.has(site.id) || !!current?.count))
}

function showObjectives() {
  if (transition && lessonPhase(transition.elapsed) !== 'reveal') return
  const step = (transition ? lessonControls() : controls).step
  const drawing = step === 'draw' && selected !== undefined && selected !== 'eraser'
  const guideBack = returnToDrawing && controls.attack && playing && !pending.erase
  const raid = isClearing(level) && !owned.has(site.id)
  const tip = guideBack ? { action: 'Defeat the Peasants', detail: 'Select a soldier and draw reinforcements' }
    : step === 'capture' && pending.erase && !owned.size ? { action: 'Draw soldiers to erase', detail: 'Drag across open ground' }
    : raid && !pending.draw && !pending.erase && playing && (!step || step === 'capture') ? { action: 'Defeat the Peasants', detail: 'Draw reinforcements to help your troops' }
    : step ? onboardingHint(step, { playing, drawing, erasing: selected === 'eraser',
      points: upgradePoints, units: army.roster.length, drawn: drawnTroops, erased: erasedTroops })
    : selected === 'eraser' ? eraserHint
    : battleUi?.showTacticalHint(level, current, army, battleScenery, signal) ?? drawHint(current)
  hint.hidden = !step && selected === undefined
  brushes.classList.toggle('teach-eraser', !transition && step === 'erase')
  brushes.classList.toggle('teach-soldier', !transition && guideBack)
  upgrades.classList.toggle('teaching', !transition && step === 'upgrade' && upgradePoints > 0)
  hint.classList.toggle('onboarding', !!step || guideBack)
  hint.classList.toggle('lesson', drawing)
  updateHintVisibility()
  signal.hidden = !tip.kind
  action.textContent = tip.action
  objective.textContent = tip.detail
}

type PreparedBattle = Readonly<{
  art: Awaited<ReturnType<typeof battleArt>>
  army: ReturnType<typeof armyFor>
  input: BattleInput
}>

async function requestBattle(source: (signal: AbortSignal) => Level | Promise<Level>, faction: Race,
  commit: (next: Level, battle: PreparedBattle) => void): Promise<boolean> {
  hideFailedLoad()
  const request = beginRequest()
  const { signal } = request
  const cancelled = new Promise<undefined>(resolve => signal.addEventListener('abort', () => resolve(undefined), { once: true }))
  try {
    const next = await Promise.race([cancelled, source(signal)])
    if (!next || signal.aborted) return false
    const worker = startSimulation()
    const plan = plans[faction]
    const loan = next === activeBattle?.arena ? activeBattle.siegeLoan : undefined
    const equipped = loan ? [...rewards, loan] : rewards
    const currentArmy = armyFor(plan, equipped)
    const input = resolveBattleInput({ ...next, ...currentArmy }, plan.catalog, currentArmy.roster)
    const art = battleArt(next, faction, equipped, async () => {
      await new Promise(requestAnimationFrame)
      signal.throwIfAborted()
    })
    const prepared = needsDefenses(input) ? Promise.all([art, worker.prepareDefenses()]).then(([art]) => art) : art
    const ready = await Promise.race([cancelled, prepared])
    if (!ready || signal.aborted) return false
    commit(next, { art: ready, army: currentArmy, input })
    return true
  } catch (reason) {
    if (!signal.aborted) throw reason
    return false
  } finally {
    if (requested === request) cancelRequest()
  }
}

async function load(next: Level) {
  return requestBattle(() => next, race, (next, prepared) => showBattle(next, prepared, undefined))
}

const settlementSource = (destination: Location) => (signal: AbortSignal) =>
  battleAt(destination, () => signal.throwIfAborted())

async function restoreBattle(destination: Location, arena: Level | undefined, faction: Race) {
  try {
    const source = settlementSource(destination)
    await requestBattle(async signal => {
      if (!arena) return source(signal)
      if ((arena.version === 16 || arena.version === worldVersion) && arena.terrain && !arena.terrain.world) {
        const planned = await source(signal)
        signal.throwIfAborted()
        const restored = { ...arena, terrain: { ...arena.terrain, world: planned.terrain!.world } }
        if (activeBattle?.arena === arena) activeBattle = { ...activeBattle, arena: restored, recorded: arena }
        arena = restored
      }
      return arena
    }, faction, (next, prepared) => {
      if (arena) restoredLayouts.set(site.id, next)
      showBattle(next, prepared, site.id)
      if (!arena && !owned.has(site.id) && !unavailableArena) checkpoint()
    })
  } catch (reason) {
    if (!(reason instanceof LoadError)) throw reason
    report(new LoadError('Could not load your saved battle.', { cause: reason }), () => void restoreBattle(destination, arena, faction))
  }
}

function showBattle(next: Level, { art: { scenery, units, portraits, ui, descriptions }, army: currentArmy, input }: PreparedBattle, district: number | undefined) {
  const faction = currentArmy.playerRace
  scene.setSheet(scenery)
  for (const page of units) scene.setUnits(page)
  audio.stop()
  stop()
  playerSheet = units[0]
  map?.strays.equip(playerSheet, scenery)
  if (army?.playerRace !== faction) {
    const { starter } = unitCatalogs[faction].opening
    document.querySelector('#demo div')!.replaceChildren(...Array.from({ length: demoTroops }, (_, i) => {
      const soldier = portrait(portraits, starter)
      soldier.style.animationDelay = i / 4 + 's'
      return soldier
    }))
  }
  army = currentArmy
  battlePortraits = portraits
  battleScenery = scenery
  level = next
  roaming = district !== undefined
  if (roaming && !campaign.hidden && !owned.has(site.id) && !approaches.has(site.id)) {
    const destination = site
    void loadKingdom().then(world => world.approach(destination, next)).catch(warnInAdvance)
  }
  battleUi = ui
  drawn = false
  canvas.inert = true
  if (ui) spells ??= ui.bindSpells(spell => {
    if (!battleBlocked()) send({ type: 'cast', spell })
  }, spell => openHandbook({ kind: 'spell', spell }))
  spells?.show(army.spells)
  if (campaign.hidden) {
    screenView = view = levelViewport(innerWidth, innerHeight, level)
    scene.resize(view, level)
  } else {
    sizeField()
    screenView = map!.relative(site)
  }
  lineDrawn = false
  drawnTroops = 0
  if (eraserReady) {
    eraserReady = false
    updateOnboarding()
  }
  sessionId++
  workerPaused = battleBlocked() || nearby?.id !== site.id
  send({ type: 'load', sessionId, level: { ...input, roaming }, paused: workerPaused,
    site: district, captured: district !== undefined && owned.has(district) })
  if (previous) simulation.recycle(previous)
  if (current) simulation.recycle(current)
  previous = current = undefined
  raidSent = false
  hotbar.show(faction, army.roster, site.id, portraits, descriptions?.unitJob)
  debug?.showBattle(level)
}

function reset() {
  return load(level)
}

function showPoints() {
  document.querySelector('#points')!.textContent = String(upgradePoints)
  upgrades.ariaLabel = `Upgrades · ${upgradePoints} upgrade ${upgradePoints === 1 ? 'point' : 'points'}`
  debug?.showPoints(upgradePoints)
}

let requestedPersistence = false
let latestSave = 0
function saveProgress(battle: Location | null) {
  if (!storage) return
  const saving = ++latestSave
  notices.remove(savedMessage)
  showSaveStatus('Saving campaign… Wait before reloading.', 'pending')
  const coordinates = ({ col, row }: Location) => ({ col, row })
  const checkpoint = battle && activeBattle?.siteId === battle.id ? activeBattle : undefined
  const arena = checkpoint?.recorded ?? checkpoint?.arena
  const saved = storage.save({
    seed: kingdom.seed, layout: latestLayout, points: upgradePoints, rewards, race,
    playerColor: progress.playerColor, openingMilestone, ...saveOnboardings(pending),
    owned: Array.from(owned.values(), coordinates), lastVictory: lastVictory && coordinates(lastVictory),
    battle: battle && coordinates(battle),
  }, !battle && unavailableArena ? 'retain' : arena).then(() => {
    if (saving === latestSave) {
      if (unavailableArena) showUnavailableArena()
      else showSaveStatus('', 'saved')
      notices.add(savedMessage)
    }
    return true
  }, error => {
    console.error('Cannot save campaign progress.', { error })
    if (saving !== latestSave) return false
    showSaveStatus(error instanceof CampaignConflict
      ? 'Campaign data changed in another tab or was cleared. Reload to continue saving.'
      : error instanceof UnsupportedCampaignSave ? error.message
        : 'Campaign progress could not be saved. Check your browser’s site data settings.', 'error')
    return false
  })
  if (!requestedPersistence && navigator.userActivation?.isActive && navigator.storage?.persist) {
    requestedPersistence = true
    void navigator.storage.persist().catch(error => {
      console.warn('Cannot request persistent browser storage.', { error })
    })
  }
  return saved
}

function checkpoint() {
  checkpointSite = site
  if (activeBattle?.arena !== level) activeBattle = { siteId: site.id, arena: level }
  unavailableArena = undefined
  saveProgress(site)
}

function moveCamera(near: Location | undefined, active: boolean) {
  screenView = map!.relative(site)
  if (roaming && approaches.has(site.id) && map!.visible) sizeField()
  const scaleChanged = playing !== active
  const leaving = playing && !active
  playing = active
  nearby = near
  if (scaleChanged && (controls.step || returnToDrawing)) showObjectives()
  else updateHintVisibility()
  if (active && near?.id === site.id) idleSince = undefined
  else idleSince ??= performance.now()
  if (leaving) {
    idleSince = performance.now()
    stop()
    send({ type: 'zoom-out' })
    for (const id of approaches.keys()) if (owned.has(id)) approaches.delete(id)
    if (owned.has(site.id)) sizeField()
  }
  syncBattlePause()
  const showDistrict = near && (active || touched.has(near.id) || owned.has(near.id))
  if (entering && (entering.destination.id !== near?.id || !showDistrict)) {
    cancelRequest()
    entering = undefined
  }
  if (near && near.id !== site.id && !entering && showDistrict && !worldPaused() && !picker.open) {
    stop()
    const entry = entering = { destination: near }
    const saved = activeBattle
    const source = saved?.siteId === near.id ? () => saved.arena : settlementSource(near)
    void requestBattle(source, race, (next, prepared) => {
      site = near
      idleSince = playing ? undefined : performance.now()
      showBattle(next, prepared, site.id)
    }).catch(reason => report(reason, () => map?.refresh())).finally(() => {
      if (entering === entry) entering = undefined
    })
  }
  moved()
}

function changeArmy(faction: Race) {
  entering = undefined
  race = faction
  saveProgress(checkpointSite)
  changing++
  syncBattlePause()
  void requestBattle(() => level, faction, (next, battle) => {
    showBattle(next, battle, site.id)
  }).catch(reason => report(reason, () => changeArmy(faction))).finally(() => {
    changing--
    syncBattlePause()
    map?.refresh()
  })
}

async function train() {
  if (training.open || !level) return
  const factions = openingMilestone === openingMilestones.factionChoice ? Object.keys(races) as Race[] : [race]
  const [{ showTree }, portraits] = await Promise.all([
    upgradesScreen(),
    Promise.all(factions.map(async id => [id, await loadPortraits(id)] as const)),
  ])
  if (!controls.upgrade || menu.open || training.open || picker.open || handbook.open) return
  training.classList.toggle('teaching', upgrades.classList.contains('teaching'))
  showTree(race, rewards, upgradePoints, openingMilestone, new Map(portraits), (faction, purchased, balance, milestone) => {
    rewards = purchased
    openingMilestone = milestone
    upgradePoints = balance
    training.classList.remove('teaching')
    finishStep('upgrade')
    showPoints()
    changeArmy(faction)
  })
  syncBattlePause()
}

function capture() {
  if (owned.has(site.id)) return
  const points = victoryPoints(site, owned)
  const recruit = siegeRecruit(plans[race].catalog, owned.size + 1, rewards)
  owned.set(site.id, site)
  upgradePoints += points
  eraserReady = returnToDrawing = false
  finishStep('capture')
  if (recruit) {
    rewards = [...rewards, recruit]
    if (openingMilestone === openingMilestones.factionLocked) openingMilestone = openingMilestones.expeditionAvailable
  }
  lastVictory = site
  if (checkpointSite?.id === site.id) {
    activeBattle = undefined
    checkpointSite = null
  }
  showPoints()
  if (recruit) changeArmy(race)
  else saveProgress(checkpointSite)
  map?.capture(site)
  notices.add(site.name + ' captured · +' + points + (points === 1 ? ' point' : ' points'))
}

function openMenu() {
  const onMap = !level || nearby?.id !== site.id
  battleTitle.textContent = onMap ? 'Settings' : site.name
  menu.classList.toggle('on-map', onMap)
  menuStatus.textContent = gameMenu ? '' : 'Loading game menu…'
  if (!menu.open) menu.showModal()
  menuBody.scrollTop = 0
  syncBattlePause()
  void menuScreen().then(view => {
    if (!menu.open) return
    view.show(!onMap ? { level, scenery: battleScenery, portraits: battlePortraits, frame: current } : undefined,
      race, !level || openingMilestone !== openingMilestones.factionChoice, !!level)
    menuStatus.textContent = ''
  }, reason => {
    if (menu.open) menuStatus.textContent = reason.message
  })
}

gear.onclick = openMenu
if (menu.open) openMenu()
handbook.querySelector<HTMLButtonElement>('#close-handbook')!.onclick = () => handbook.close()
handbook.onclose = () => {
  if (!handbook.open) answerHandbook = undefined
  resumeView()
}
function resumeView() {
  syncBattlePause()
  if (!worldPaused() && !picker.open) map?.refresh()
}
menu.onclose = confirmation.onclose = training.onclose = picker.onclose = resumeView
const actions = gear.parentElement!
const advanced = document.querySelector<HTMLDialogElement>('#advanced')!
function placeOverlays() {
  const panel = [handbook, picker, training].find(dialog => dialog.open)
  const host = panel ?? actions
  if (gear.parentElement !== host) host.append(gear)
  const top = [confirmation, advanced, menu].find(dialog => dialog.open) ?? panel ?? document.body
  if (notification.parentElement !== top) top.append(notification)
}
const overlays = new MutationObserver(placeOverlays)
for (const dialog of document.querySelectorAll('dialog')) overlays.observe(dialog, { attributeFilter: ['open'] })
placeOverlays()
if (!('closedBy' in HTMLDialogElement.prototype)) void import('./dialog-dismiss.ts')
document.querySelector('#open-army')!.addEventListener('click', syncBattlePause)
upgrades.addEventListener('click', () => void train().catch(report))

window.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
  if (e.target instanceof HTMLInputElement && e.target.type !== 'checkbox') return
  if (confirmation.open || training.open || picker.open || handbook.open) return
  if (menu.open || e.shiftKey) return
  if (e.code === 'Escape') {
    if (document.querySelector('dialog[open]')) return
    e.preventDefault()
    openMenu()
  }
  if (battleBlocked()) return
  if (e.code === 'KeyB') hotbar.openPicker()
  spells?.activate(e.code)
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code)
  if (digit) hotbar.activate(digit[1])
})
window.addEventListener('keydown', e => {
  if (!sessionId || e.repeat || e.metaKey || document.querySelector('dialog[open]')) return
  const secret = e.code === 'KeyD' && e.ctrlKey && e.altKey && e.shiftKey
  const backtick = development && e.code === 'Backquote' && !e.ctrlKey && !e.altKey
  if (!secret && !backtick) return
  e.preventDefault()
  debugWindow().then(({ toggleWindow, toggleExpanded }) => secret ? toggleExpanded() : toggleWindow())
})
document.addEventListener('visibilitychange', syncBattlePause)
window.addEventListener('blur', syncBattlePause)
window.addEventListener('focus', resumeView)

function receive(data: GameSnapshot) {
  if (data.sessionId !== sessionId) return simulation.recycle(data)
  if (previous) simulation.recycle(previous)
  previous = current
  current = data
  if (data.pauseRequest === handbookRequest && handbook.open) {
    answerHandbook?.(data)
    answerHandbook = undefined
  }
  // The simulation has answered, so a stroke now summons troops. scripts/startup.html reads both marks.
  if (!previous) {
    canvas.inert = false
    if (menu.open) openMenu()
    performance.mark('battle-playable')
  }
  spells?.update(data)
  hotbar.update(data)
  if (previous && !battleBlocked()) audio.damage(previous.impacts, data.impacts)
  const enemiesChanged = !previous || data.hp.some((life, i) => !life && previous!.hp[i])
    || data.guards.some((g, i) => Boolean(g.hp) !== Boolean(previous!.guards[i]?.hp))
  const guardsMoved = data.guards.some((g, i) => g.hp && (g.x !== previous?.guards[i]?.x || g.y !== previous?.guards[i]?.y))
  // Advice is hidden during combat. Recheck support when the field clears and guards return home.
  const updateAdvice = !data.count && (previous?.count || guardsMoved
    || (selected !== undefined && selected !== 'eraser' && !controls.step && battleUi?.supportAdviceChanged(previous, data)))
  if (enemiesChanged || updateAdvice || (data.casualties && !previous?.casualties)) showObjectives()
  const reserve = hoveredReserve()
  const trainingChanged = reserve !== undefined
    && trainingBucket(data.training[reserve]) !== trainingBucket(previous?.training[reserve])
  if (enemiesChanged || guardsMoved || trainingChanged) refresh()
  received = performance.now()
  if (menu.open) gameMenu?.update(level, data)
  if (previous) countErased(data.erasedByBrush - previous.erasedByBrush)
  if (!previous) startRaid()
  if (isVictory(data)) capture()
  updateHintVisibility()
}

function frameAlpha(time: number): number {
  return Math.min(1, Math.max(0, (time - received) / stepMs))
}

function render(time: number) {
  const focused = !document.hidden && document.hasFocus()
  if (drawn && focused && preloadAudio) {
    preloadAudio = false
    void audio.preload().catch(warnInAdvance)
  }
  advanceLesson(time)
  if (current && (pending.draw || pending.erase)) checkLessons(current)
  map?.strays.draw(time, battleBlocked())
  if (current && (campaign.hidden || map?.visible || scene.needsGroundFrame())) {
    scene.draw(view, previous ?? current, current, frameAlpha(time), time, idleSince, map?.approachColumns)
    if (!drawn) {
      drawn = true
      performance.mark('battle-drawn')
      if (current.awaitingRaid && !raidReady) requestAnimationFrame(prepareRaid)
      if (campaign.hidden) requestAnimationFrame(openWorld)
    }
  }
  // A battle that is still opening comes first.
  warmUp?.frame(time, !requested && (drawn || !campaign.hidden) && focused)
  requestAnimationFrame(render)
}

function connectWorld() {
  void worldMap().catch(reason => report(reason, connectWorld))
}

function openWorld() {
  startGround()
  void mapScreen().then(atlas => {
    if (!campaign.hidden) return
    if (lastLocal !== undefined) {
      requestAnimationFrame(openWorld)
      return
    }
    const initial = screenView
    sizeField()
    atlas.strays.equip(playerSheet, battleScenery)
    atlas.show(site, initial, view, earlyWheels.splice(0))
    startRaid()
    connectWorld()
    void background().then(queue => queue.restart(), warnInAdvance)
  }).catch(reason => report(reason, openWorld))
}

showPoints()
updateOnboarding()
hint.hidden = !pending.draw
hint.classList.toggle('lesson', pending.draw)
startSimulation()
void restoreBattle(site, storage?.arena, race)
requestAnimationFrame(render)
