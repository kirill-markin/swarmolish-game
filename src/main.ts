import { biomeFor } from './content/biomes.ts'
import { buildingCatalogs } from './content/buildings.ts'
import { grounds } from './content/ground.ts'
import { materialAt } from './content/materials.ts'
import { races, type Race } from './content/races.ts'
import { adjustDebugPoints, armyFor, openingMilestones, plans, victoryPoints, type Rewards } from './progression.ts'
import { bindSpells } from './input/spells.ts'
import { lazy, LoadError } from './lazy.ts'
import { createWarmUp, type Calm } from './warm-up.ts'
import type { BattleOutcome } from './battle-result.ts'
import type { WorldMap } from './campaign.ts'
import type { DebugWindow } from './debug.ts'
import { CampaignConflict, freshCampaign, openCampaign, UnsupportedCampaignSave } from './campaign-save.ts'
import { moatGeometry, overlapsWater, protectedGround } from './fort.ts'
import { battleHint, eraserHint, lineHint, objectives } from './guidance.ts'
import { LegacyLessonCleanupError, legacyLineDrawn, lineTroops } from './lesson.ts'
import { portrait, type Portraits } from './roster.ts'
import { defenderUnit } from './content/creatures.ts'
import { unitCatalogs, unitFor } from './content/units.ts'
import { bindHotbar } from './input/hotbar.ts'
import { capitalSite, latestLayout, type Location } from './generation/campaign-base.ts'
import { firstBattle, worldVersion } from './generation/opening-level.ts'
import { obstruction } from './terrain.ts'
import { bindCamera } from './input/camera.ts'
import { bindBrush, type BrushPreview } from './input/brush.ts'
import { bindBattleAudio } from './battle-audio.ts'
import { badges, badgeSize, badgeTile } from './rendering/sheet.ts'
import { obstacleRow } from './rendering/landscape-layout.ts'
import { holdGround, prepareGround } from './rendering/grounds.ts'
import { createScene } from './rendering/scene.ts'
import { loadSheet, loadUnits } from './rendering/sheets.ts'
import { portraitSize } from './rendering/unit-sheet.ts'
import { resolveBattleInput, type BattleInput } from './simulation/battle-input.ts'
import { bindSimulation } from './simulation/worker-client.ts'
import { needsDefenses, type GameCommand } from './simulation/worker-protocol.ts'
import { isVictory, radius, siteFootprint, siteSpec, stepMs, type GameSnapshot, type Level, type Point, type Tool, type View } from './world.ts'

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
  document.querySelector('#opening[open]')?.append(error)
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

const saveNotices = document.querySelectorAll<HTMLElement>('[data-save-status]')
let hideSaved: number | undefined
function showSaveStatus(message: string, state: 'pending' | 'saved' | 'error') {
  clearTimeout(hideSaved)
  for (const notice of saveNotices) {
    notice.dataset.state = state
    notice.textContent = message
  }
  if (state === 'saved' && message) {
    hideSaved = window.setTimeout(() => unavailableArena ? showUnavailableArena() : showSaveStatus('', 'saved'), 2500)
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
  showSaveStatus('The saved battle needs a compatible defender. You can withdraw from it in the menu or start a new battle.', 'error')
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
const existingKingdom = progress.owned.length ? await loadKingdom() : undefined
let kingdom = existingKingdom ?? { seed: progress.seed, capital: capitalSite(progress.seed) }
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
let site = progress.battle ? restoreSite(progress.battle) : kingdom.capital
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

// Prepared battles and replays share the level so its painted ground is reused.
const battles = new Map<number, Level>()
async function battleAt(destination: Location): Promise<Level> {
  const { id } = destination
  const cached = battles.get(id)
  if (cached) return cached
  const next = id === 0 ? firstBattle(progress.seed) : await (await loadKingdom()).district(destination)
  if (battles.size >= 8) battles.delete(battles.keys().next().value!)
  battles.set(id, next)
  return next
}
let activeBattle = storage?.arena && { siteId: site.id, arena: storage.arena }

let simulation: ReturnType<typeof bindSimulation>
function startSimulation() {
  if (simulation) return simulation
  const worker = new Worker(new URL('./simulation/worker.ts', import.meta.url), { type: 'module' })
  return simulation = bindSimulation(worker, receive, event => {
    if (opening.open) for (const button of factionButtons) button.disabled = true
    report(event.message || 'The simulation worker failed to start. Reload the page to try again.')
  })
}
// A failure here is repeated, and shown, when the player needs the result.
const warnInAdvance = (reason: unknown) => console.warn('Cannot prepare a screen in advance.', { reason })
const campaign = document.querySelector<HTMLElement>('#campaign')!
const gear = document.querySelector<HTMLButtonElement>('#gear')!
let map: WorldMap | undefined
const worldMap = lazy('world map', async () => {
  const [{ bindCampaign }, world] = await Promise.all([import('./campaign.ts'), loadKingdom()])
  kingdom = world
  map = bindCampaign(world, owned, progress.playerColor, train, report)
  return map
})
const upgradesScreen = lazy('upgrades', () => import('./victory.ts'))
const resultsScreen = lazy('battle results', () => import('./battle-result.ts'))

const canvas = document.querySelector<HTMLCanvasElement>('#game')!
const groundCanvas = document.querySelector<HTMLCanvasElement>('#ground')!
let scene: ReturnType<typeof createScene>
const audio = bindBattleAudio()
const startGround = holdGround()
let preloadAudio = true
const icon = document.querySelector<HTMLCanvasElement>('#knight')!.getContext('2d')!
const battleTitle = document.querySelector('#menu-title')!
const withdraw = document.querySelector<HTMLButtonElement>('#withdraw')!
const replay = document.querySelector<HTMLButtonElement>('#replay')!
const keeps = document.querySelector('#keeps')!
const guards = document.querySelector('#guards')!
const towers = document.querySelector('#towers')!
const supports = ([...badges, 'stables', 'aviary', 'menagerie'] as const).map(kind => {
  const output = document.querySelector<HTMLOutputElement>('#' + kind)!
  const row = output.parentElement!
  const emblem = row.querySelector('canvas')!
  const badge = kind === 'stables' || kind === 'aviary' || kind === 'menagerie' ? 'barracks' : kind
  return { kind, badge, output, row, emblem }
})
const menu = document.querySelector<HTMLDialogElement>('#menu')!
const confirmation = document.querySelector<HTMLDialogElement>('#reset-confirmation')!
const training = document.querySelector<HTMLDialogElement>('#training')!
const picker = document.querySelector<HTMLDialogElement>('#army-picker')!
const count = document.querySelector('#count')!
const casualties = document.querySelector('#casualties')!
const hits = document.querySelector('#hits')!
const hint = document.querySelector<HTMLElement>('#hint')!
const action = document.querySelector<HTMLElement>('#action')!
const signal = document.querySelector<HTMLCanvasElement>('#signal')!
const objective = document.querySelector('#objective')!
const opening = document.querySelector<HTMLDialogElement>('#opening')!
const factionButtons = [...opening.querySelectorAll<HTMLButtonElement>('[data-race]')]
const send = (cmd: GameCommand) => simulation.send(cmd)

const spells = bindSpells(spell => {
  if (!battleBlocked()) send({ type: 'cast', spell })
})
let race = progress.race
let army: ReturnType<typeof armyFor>
let selected: Tool | undefined
let lineDrawn = progress.lineDrawn
const teaching = () => !lineDrawn && selected !== 'eraser'

const hotbar = bindHotbar(tool => {
  selected = tool
  canvas.classList.toggle('empty', tool === undefined)
  if (canvas.classList.contains('panning')) camera.setPan(false)
  hint.hidden = tool === undefined
  if (tool === undefined) stop()
  else send({ type: 'select', tool })
  showObjectives()
  refresh()
}, () => stop())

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
let received = 0
let drawn = false
let outcome: BattleOutcome | undefined

function footprint(): number {
  return selected === undefined || selected === 'eraser' ? radius : unitFor(army.playerRace, selected).body.radius
}

function trainingBucket(ticks: number | undefined): number | undefined {
  return ticks !== undefined && ticks > 0 ? Math.ceil(ticks * (stepMs / 1000)) : ticks
}

function preview({ x, y }: Point): BrushPreview {
  if (selected === 'eraser') return 'Erase'
  const size = footprint()
  const blocked = obstruction(level, x, y, size)
  if (blocked) return (blocked === 'edge' ? undefined : grounds[blocked].brushHint) ?? 'Draw on open ground'
  const touches = (point: Point, targetRadius: number) => (point.x - x) ** 2 + (point.y - y) ** 2 < (targetRadius + size) ** 2
  const site = [...level.buildings, ...level.towers].findIndex((p, i) => current?.hp[i] !== 0 && touches(p, siteFootprint(p, siteSpec(level, i)).radius))
  if (site >= 0) {
    const building = siteSpec(level, site).name
    const protectedSite = level.fort?.keep === site
    const reserve = site < level.buildings.length ? -1 : level.guards.findIndex(home => home.reserveFor === site - level.buildings.length)
    if (reserve < 0) return building + (protectedSite ? ' · Draw outside' : ' · Draw nearby')
    const name = defenderUnit(level.guards[reserve].creature, level.race).name
    const bucket = trainingBucket(current?.training[reserve])
    const state = bucket === undefined ? 'training' : bucket === -1 ? 'exit blocked'
      : bucket === 0 ? 'deployed' : `${bucket}s left`
    return { action: `${building} · ${name} · ${state}`, reserve }
  }
  if (current) {
    const index = current.guards.findIndex((guard, i) => guard.hp && touches(guard, level.guards[i].creature.body.radius))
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

let openingMap = false
function battleBlocked() {
  return openingMap || !sessionId || Boolean(outcome) || pageAway || document.hidden || !document.hasFocus()
    || !campaign.hidden || opening.open || menu.open || confirmation.open || training.open || picker.open
}

function syncBattlePause() {
  if (workerPaused === undefined) return
  const paused = battleBlocked()
  if (paused === workerPaused) return
  workerPaused = paused
  if (paused) {
    stop()
    audio.stop()
  }
  send({ type: paused ? 'pause' : 'resume' })
}

const camera = bindCamera(canvas, battleBlocked, next => {
  view = next
  scene.pan(view)
  moved()
}, () => stop())
const { stop, refresh, moved, hoveredReserve } = bindBrush(canvas, battleBlocked, () => view, preview, footprint, send, () => {
  if (lineDrawn) return
  lineDrawn = true
  saveProgress(site)
})
const development = import.meta.env.DEV && import.meta.env.VITE_DEBUG !== 'false'
let debug: DebugWindow | undefined
const debugWindow = lazy('debug window', async () => {
  const [{ bindDebug }, { generateLevel }] = await Promise.all([import('./debug.ts'), loadLevels()])
  debug = bindDebug(development, {
    getLevel: () => level, jump: number => load(generateLevel(level.seed, number)), replay: reset,
    regenerate: () => load(generateLevel(newSeed(), level.number)),
    change: setting => load(generateLevel(level.seed, level.number, setting)),
    win: () => finishBattle('victory'), lose: () => finishBattle('defeat'),
    adjustPoints: delta => {
      upgradePoints = adjustDebugPoints(upgradePoints, delta)
      saveProgress(activeBattle ? site : null)
      showPoints()
    },
  })
  debug.showPoints(upgradePoints)
  debug.showBattle(campaign.hidden ? level : undefined)
  return debug
})

const warmUp = createWarmUp({
  currentArt: async () => { if (race) await loadPortraits(race) },
  laterScreens: [resultsScreen, worldMap, upgradesScreen, ...development ? [debugWindow] : []],
  victoryMap: async calm => {
    const map = await worldMap()
    if (campaign.hidden) await map.prepare(site, new Map(owned).set(site.id, site), calm)
  },
  nextBattle: async calm => {
    const world = await loadKingdom()
    const next = world.frontier(campaign.hidden ? new Map(owned).set(site.id, site) : owned).values().next().value
    if (next && race) await prepareBattle(next, race, calm)
  },
  laterArt: () => loadSheet('demons'),
  sounds: audio.prepare,
}, paused => {
  if (paused && campaign.hidden) map?.pausePainting()
  else map?.resumePainting()
}, warnInAdvance)

async function loadPortraits(faction: Race): Promise<Portraits> {
  return { race: faction, bitmap: await loadSheet(`${faction}-portraits`), starter: false }
}

async function battleArt(next: Level, faction: Race, calm: Calm) {
  const { id, race: defender, biome } = kingdom.capital
  const openingArena = next === battles.get(id) || (activeBattle?.siteId === id && next === activeBattle.arena)
  const starter = openingArena && !rewards.length
  const openingScenery = starter && next.race === defender && !needsDefenses(next)
    && obstacleRow(next.biome) === obstacleRow(biome)
    && next.buildings.every(({ buildingId, material }) => buildingCatalogs[defender].strongholds.hut
      .some(spec => spec.contentId === buildingId && materialAt(spec.materialSchedule, 1) === material))
  const scenery = loadSheet(openingScenery ? 'first' : next.race)
  const attacker = loadUnits(faction, starter)
  const units = Promise.all([
    attacker,
    next.guards.length && next.race !== faction ? loadUnits(next.race, false) : undefined,
  ]).then(([player, enemy]) => enemy ? [player, enemy] : [player])
  const portraits = starter ? attacker.then(({ bitmap }): Portraits => ({
    race: faction, bitmap, starter: true,
  })) : loadPortraits(faction)

  let preparing = true
  const prepareScenery = scenery.then(async sheet => {
    while (preparing) {
      await calm()
      if (!preparing) break
      scene ??= createScene(canvas, groundCanvas)
      if (scene.prepareSheet(sheet)) break
    }
    return sheet
  })
  try {
    const [prepared, pages, icons] = await Promise.all([prepareScenery, units, portraits])
    for (const page of pages) {
      await calm()
      while (!scene.prepareUnits(page)) await calm()
    }
    return { scenery: prepared, units: pages, portraits: icons }
  } finally {
    preparing = false
  }
}

async function prepareBattle(destination: Location, faction: Race, calm: Calm): Promise<void> {
  await calm()
  const next = await battleAt(destination)
  const ground = prepareGround(next).catch(warnInAdvance)
  const art = battleArt(next, faction, calm)
  try {
    await Promise.all([art, needsDefenses(next) && startSimulation().prepareDefenses(), ground])
  } catch (reason) {
    // This pass has one calm-frame continuation. Finish pending art before the next step can use it.
    await Promise.allSettled([art])
    throw reason
  }
}

function resize() {
  stop()
  view = camera.resize(level)
  scene.resize(view, level)
}

function showObjectives() {
  const left = objectives(level, current)
  const initial = objectives(level, undefined)
  keeps.textContent = String(left.keeps)
  guards.textContent = String(left.guards)
  towers.textContent = String(left.towers)
  const tip = teaching() ? lineHint
    : selected === 'eraser' ? eraserHint
      : battleHint(level, current, army.roster, left)
  for (const { kind, row, output, emblem } of supports) {
    row.hidden = !initial[kind]
    output.textContent = String(left[kind])
    if (tip.kind === kind) {
      const ctx = signal.getContext('2d')!
      ctx.clearRect(0, 0, badgeSize, badgeSize)
      ctx.drawImage(emblem, 0, 0)
    }
  }
  signal.hidden = !tip.kind
  hint.classList.toggle('lesson', teaching())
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
    const art = battleArt(next, faction, async () => {
      await new Promise(requestAnimationFrame)
      signal.throwIfAborted()
    })
    const prepared = needsDefenses(next) ? Promise.all([art, worker.prepareDefenses()]).then(([art]) => art) : art
    const ready = await Promise.race([cancelled, prepared])
    if (!ready || signal.aborted) return false
    const plan = plans[faction]
    const currentArmy = armyFor(plan, rewards)
    const input = resolveBattleInput({ ...next, ...currentArmy }, plan.catalog, currentArmy.roster)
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
  const faction = race
  if (!faction) throw new Error('Choose a faction before starting a battle.')
  return requestBattle(() => next, faction, showBattle)
}

const settlementSource = (destination: Location) => () => battleAt(destination)

async function restoreBattle(destination: Location, arena: Level | undefined, faction: Race) {
  try {
    if ((arena?.version === 16 || arena?.version === worldVersion) && arena.terrain) {
      const planned = await battleAt(destination)
      arena = { ...arena, terrain: { ...arena.terrain, world: planned.terrain!.world } }
      activeBattle = { siteId: destination.id, arena }
    }
    await requestBattle(arena ? () => arena! : settlementSource(destination), faction, arena ? showBattle : enterBattle)
  } catch (reason) {
    if (!(reason instanceof LoadError)) throw reason
    report(new LoadError('Could not load your saved battle.', { cause: reason }), () => void restoreBattle(destination, arena, faction))
  }
}

function showBattle(next: Level, { art: { scenery, units, portraits }, army: currentArmy, input }: PreparedBattle) {
  const faction = currentArmy.playerRace
  scene.setSheet(scenery)
  for (const page of units) scene.setUnits(page)
  audio.stop()
  camera.center(next.buildings[0])
  if (army?.playerRace !== faction) {
    const { starter } = unitCatalogs[faction].opening
    document.querySelector('#demo div')!.replaceChildren(...Array.from({ length: lineTroops }, (_, i) => {
      const soldier = portrait(portraits, starter)
      soldier.style.animationDelay = i / 4 + 's'
      return soldier
    }))
    icon.clearRect(0, 0, portraitSize, portraitSize)
    icon.drawImage(portrait(portraits, starter), 0, 0)
  }
  for (const { badge, emblem } of supports) {
    const { u, v } = badgeTile(badge)
    const ctx = emblem.getContext('2d')!
    ctx.clearRect(0, 0, badgeSize, badgeSize)
    ctx.drawImage(scenery, u, v, badgeSize, badgeSize, 0, 0, badgeSize, badgeSize)
  }
  army = currentArmy
  level = next
  drawn = false
  canvas.inert = true
  spells.show(army.spells)
  resize()
  if (!campaign.hidden) scene.clear()
  menu.close()
  campaign.hidden = true
  outcome = undefined
  sessionId++
  workerPaused = battleBlocked()
  send({ type: 'load', sessionId, level: input, paused: workerPaused })
  if (previous) simulation.recycle(previous)
  if (current) simulation.recycle(current)
  previous = current = undefined
  battleTitle.textContent = site.name
  const spec = races[level.race]
  document.querySelector('#battlefield')!.textContent = 'Difficulty ' + level.number + ' · ' + spec.name + ' · ' + biomeFor(level.biome).name
  document.querySelector('#defenders')!.textContent = [...new Set(level.guards.map(({ creature }) => defenderUnit(creature, level.race).name))].join(' · ')
  count.textContent = casualties.textContent = hits.textContent = '0'
  hotbar.show(faction, army.roster, site.id, portraits)
  hint.classList.remove('playing')
  debug?.showBattle(level)
}

function reset() {
  return load(level)
}

function showPoints() {
  document.querySelector('#points')!.textContent = String(upgradePoints)
  document.querySelector('#upgrades')!.ariaLabel = `Upgrades · ${upgradePoints} upgrade ${upgradePoints === 1 ? 'point' : 'points'}`
  debug?.showPoints(upgradePoints)
}

let requestedPersistence = false
let latestSave = 0
function saveProgress(battle: Location | null) {
  if (!storage) return
  const saving = ++latestSave
  showSaveStatus('Saving campaign… Wait before reloading.', 'pending')
  const coordinates = ({ col, row }: Location) => ({ col, row })
  const arena = battle && activeBattle?.siteId === battle.id ? activeBattle.arena : undefined
  const saved = storage.save({
    seed: kingdom.seed, layout: latestLayout, points: upgradePoints, rewards, race,
    playerColor: progress.playerColor, openingMilestone, lineDrawn,
    owned: Array.from(owned.values(), coordinates), lastVictory: lastVictory && coordinates(lastVictory),
    battle: battle && coordinates(battle),
  }, !battle && unavailableArena ? 'retain' : arena).then(() => {
    if (saving === latestSave) showSaveStatus('Campaign saved.', 'saved')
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

function enterBattle(next: Level, battle: PreparedBattle) {
  showBattle(next, battle)
  activeBattle = { siteId: site.id, arena: next }
  unavailableArena = undefined
  saveProgress(site)
}

function startBattle(destination: Location, faction: Race) {
  if (!owned.size && destination.id !== kingdom.capital.id) return Promise.resolve(false)
  return requestBattle(settlementSource(destination), faction, (next, battle) => {
    race = faction
    site = destination
    enterBattle(next, battle)
  })
}

async function train(destination: Location | undefined) {
  if (!race) throw new Error('Choose a faction before preparing an expedition.')
  if (activeBattle || (!owned.size && !destination)) return
  const faction = race
  if (destination && !owned.size) {
    await startBattle(destination, faction)
    return
  }
  hideFailedLoad()
  if (destination) warmUp.restart(calm => prepareBattle(destination, faction, calm))
  const request = beginRequest()
  const factions = openingMilestone === openingMilestones.factionChoice ? Object.keys(races) as Race[] : [faction]
  const art = await Promise.all([
    upgradesScreen(),
    Promise.all(factions.map(async id => [id, await loadPortraits(id)] as const)),
  ]).catch(reason => {
    if (requested === request) {
      cancelRequest()
      throw reason
    }
    warnInAdvance(reason)
  })
  if (!art || requested !== request || menu.open) return
  const [{ showTree }, portraits] = art
  cancelRequest()
  const expedition = destination && {
    destination,
    start: () => {
      if (race && openingMilestone === openingMilestones.expeditionAvailable) void startBattle(destination, race)
    },
  }
  showTree(expedition, faction, rewards, upgradePoints, openingMilestone, new Map(portraits), (faction, purchased, balance, milestone) => {
    race = faction
    rewards = purchased
    openingMilestone = milestone
    upgradePoints = balance
    if (destination) warmUp.restart(calm => prepareBattle(destination, faction, calm))
    saveProgress(null)
    showPoints()
  })
  syncBattlePause()
}

async function explore() {
  if (battleBlocked() || requested || !current) return
  const session = sessionId
  openingMap = true
  syncBattlePause()
  const atlas = await worldMap().catch(report)
  openingMap = false
  if (!atlas || session !== sessionId || battleBlocked() || requested) {
    syncBattlePause()
    return
  }
  canvas.inert = true
  campaign.classList.remove('conquest')
  campaign.hidden = false
  syncBattlePause()
  debug?.showBattle(undefined)
  atlas.show(site, { view, resume() {
    campaign.hidden = true
    canvas.inert = false
    syncBattlePause()
    debug?.showBattle(level)
  } })
}
canvas.addEventListener('wheel', event => {
  if (event.deltaY <= 0) return
  event.preventDefault()
  void explore()
}, { passive: false })
window.addEventListener('keydown', event => {
  if (!event.repeat && !event.ctrlKey && !event.metaKey && ['Minus', 'NumpadSubtract'].includes(event.code)) void explore()
})
document.querySelector('#explore')!.addEventListener('click', () => {
  menu.close()
  void explore()
})

function returnToMap() {
  cancelRequest()
  hideFailedLoad()
  menu.close()
  canvas.inert = true
  hotbar.hide()
  spells.hide()
  hint.classList.add('playing')
  campaign.hidden = false
  gear.disabled = false
  showPoints()
  worldMap().then(map => {
    if (campaign.hidden) return
    map.show(lastVictory ?? kingdom.capital)
    if (!sessionId) startGround()
    warmUp.restart(undefined)
  }).catch(report)
  syncBattlePause()
  debug?.showBattle(undefined)
}

function finishBattle(result: BattleOutcome) {
  if (outcome || !campaign.hidden) return
  outcome = result
  cancelRequest()
  syncBattlePause()
  hint.classList.add('playing')
  debug?.showBattle(undefined)
  return showResult(result)
}

async function showResult(result: BattleOutcome) {
  menu.close()
  picker.close()
  hideFailedLoad()
  gear.disabled = true
  const screen = await resultsScreen().catch(reason => {
    gear.disabled = false
    report(new LoadError('Cannot load the battle results. Open the game menu to try again.', { cause: reason }))
  })
  if (!screen) return
  const won = result === 'victory'
  const points = won ? victoryPoints(site, owned) : 0
  const seconds = Math.floor((current?.tick ?? 0) * stepMs / 1000)
  screen.showBattleResult(site.name, result, points, seconds, current, reset, () => {
    if (won) {
      owned.set(site.id, site)
      upgradePoints += points
      lastVictory = site
    }
    outcome = undefined
    campaign.classList.toggle('conquest', won)
    activeBattle = undefined
    saveProgress(null)
    returnToMap()
  })
}

function openMenu() {
  if (outcome) return showResult(outcome)
  cancelRequest()
  const onMap = !campaign.hidden
  menu.classList.toggle('on-map', onMap)
  menu.classList.toggle('unavailable-arena', onMap && !!unavailableArena)
  withdraw.textContent = onMap ? 'Withdraw from saved battle' : 'Withdraw'
  battleTitle.textContent = onMap ? 'World map' : site.name
  menu.showModal()
  syncBattlePause()
}

gear.onclick = openMenu
menu.onclose = confirmation.onclose = training.onclose = picker.onclose = syncBattlePause
if (!('closedBy' in HTMLDialogElement.prototype)) void import('./dialog-dismiss.ts')
document.querySelector('#open-army')!.addEventListener('click', syncBattlePause)
document.querySelector('#reset')!.addEventListener('click', reset)
withdraw.onclick = async () => {
  if (campaign.hidden) return finishBattle('defeat')
  if (!unavailableArena) return
  const checkpoint = unavailableArena
  unavailableArena = undefined
  withdraw.disabled = true
  const saved = await saveProgress(null)
  withdraw.disabled = false
  if (saved) menu.close()
  else if (!activeBattle) unavailableArena = checkpoint
}
document.querySelector('#upgrades')!.addEventListener('click', () => train(undefined))
replay.onclick = () => {
  if (lastVictory && race) void startBattle(lastVictory, race)
}

const cancelReset = document.querySelector<HTMLButtonElement>('#cancel-reset')!
const confirmReset = document.querySelector<HTMLButtonElement>('#confirm-reset')!
const resetError = document.querySelector<HTMLElement>('#reset-error')!
function showResetConfirmation() {
  resetError.textContent = ''
  confirmation.showModal()
  syncBattlePause()
}
const resetProgress = document.querySelector<HTMLButtonElement>('#reset-progress')!
resetProgress.hidden = !campaignStore
resetProgress.onclick = showResetConfirmation
const openingReset = document.querySelector<HTMLButtonElement>('#opening-reset')!
openingReset.hidden = campaignStore?.status !== 'invalid'
openingReset.onclick = showResetConfirmation
cancelReset.onclick = () => confirmation.close()
confirmation.addEventListener('cancel', event => {
  if (confirmReset.disabled) event.preventDefault()
})
confirmReset.onclick = async () => {
  if (!campaignStore) {
    resetError.textContent = 'Campaign storage is unavailable. Reload to try again.'
    return
  }
  // A battle still waiting for its downloads would save over the reset.
  cancelRequest()
  confirmReset.disabled = cancelReset.disabled = true
  resetError.textContent = 'Resetting progress…'
  try {
    const seed = newSeed()
    await campaignStore.reset(seed === kingdom.seed ? (seed + 1) >>> 0 : seed)
    location.reload()
  } catch (error) {
    console.error('Cannot reset campaign progress.', { error })
    resetError.textContent = error instanceof CampaignConflict
      ? 'Campaign data changed in another tab or was cleared. Reload before resetting.'
      : error instanceof UnsupportedCampaignSave ? error.message
        : error instanceof LegacyLessonCleanupError
          ? 'Tutorial progress could not be cleared. Check your browser’s site data settings and try again.'
          : 'Campaign progress could not be erased. Try again.'
    confirmReset.disabled = cancelReset.disabled = false
    cancelReset.focus()
  }
}

window.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
  if (e.target instanceof HTMLInputElement && e.target.type !== 'checkbox') return
  if (gear.disabled || opening.open || confirmation.open || training.open || picker.open) return
  if (sessionId && !outcome && campaign.hidden && e.code === 'KeyR') reset()
  if (menu.open || e.shiftKey) return
  if (e.code === 'Escape') {
    if (document.querySelector('dialog[open]')) return
    e.preventDefault()
    openMenu()
  }
  if (battleBlocked()) return
  if (e.code === 'KeyB') hotbar.openPicker()
  spells.activate(e.code)
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code)
  if (digit) hotbar.activate(digit[1])
})
window.addEventListener('keydown', e => {
  if (!sessionId || outcome || e.repeat || e.metaKey || document.querySelector('dialog[open]')) return
  const secret = e.code === 'KeyD' && e.ctrlKey && e.altKey && e.shiftKey
  const backtick = development && e.code === 'Backquote' && !e.ctrlKey && !e.altKey
  if (!secret && !backtick) return
  e.preventDefault()
  debugWindow().then(({ toggleWindow, toggleExpanded }) => secret ? toggleExpanded() : toggleWindow())
})
window.addEventListener('resize', () => { if (level) resize() })
document.addEventListener('visibilitychange', syncBattlePause)
window.addEventListener('blur', syncBattlePause)
window.addEventListener('focus', syncBattlePause)

function receive(data: GameSnapshot) {
  if (data.sessionId !== sessionId || outcome || !campaign.hidden) return simulation.recycle(data)
  if (previous) simulation.recycle(previous)
  previous = current
  current = data
  // The simulation has answered, so a stroke now summons troops. scripts/startup.html reads both marks.
  if (!previous) {
    canvas.inert = false
    gear.disabled = false
    performance.mark('battle-playable')
  }
  spells.update(data)
  hotbar.update(data)
  if (previous && !battleBlocked()) audio.damage(previous.impacts, data.impacts)
  const enemiesChanged = !previous || data.hp.some((life, i) => !life && previous!.hp[i])
    || data.guards.some((g, i) => Boolean(g.hp) !== Boolean(previous!.guards[i].hp))
  const guardsMoved = data.guards.some((g, i) => g.hp && (g.x !== previous?.guards[i].x || g.y !== previous?.guards[i].y))
  // Advice is hidden during combat. Recheck support when the field clears and guards return home.
  const updateAdvice = !data.count && (previous?.count || guardsMoved
    || data.repairBudget.some((budget, i) => !budget && previous?.repairBudget[i]))
  if (enemiesChanged || updateAdvice || (data.casualties && !previous?.casualties)) showObjectives()
  const reserve = hoveredReserve()
  const trainingChanged = reserve !== undefined
    && trainingBucket(data.training[reserve]) !== trainingBucket(previous?.training[reserve])
  if (enemiesChanged || guardsMoved || trainingChanged) refresh()
  received = performance.now()
  if (data.count !== previous?.count) count.textContent = String(data.count)
  if (data.casualties !== previous?.casualties) casualties.textContent = String(data.casualties)
  if (data.hits !== previous?.hits) hits.textContent = String(data.hits)
  hint.classList.toggle('playing', data.count > 0 && !teaching())
  if (isVictory(data)) void finishBattle('victory')
}

function render(time: number) {
  const focused = !document.hidden && document.hasFocus()
  if (drawn && focused && preloadAudio) {
    preloadAudio = false
    void audio.preload().catch(warnInAdvance)
  }
  camera.update(time)
  if (current && (campaign.hidden || time - received < 850)) {
    const alpha = Math.min(1, Math.max(0, (time - received) / stepMs))
    scene.draw(view, previous ?? current, current, alpha, time)
    if (!drawn) {
      drawn = true
      performance.mark('battle-drawn')
      requestAnimationFrame(startGround)
      warmUp.restart(undefined)
    }
  }
  // A battle that is still opening comes first.
  warmUp.frame(time, !requested && (drawn || !campaign.hidden) && focused)
  requestAnimationFrame(render)
}

opening.onclose = () => {
  if (error.parentElement === opening) document.body.append(error)
}
for (const button of factionButtons) {
  const faction = button.dataset.race as Race
  button.onclick = async () => {
    for (const option of factionButtons) option.disabled = true
    try {
      if (await startBattle(kingdom.capital, faction)) {
        opening.close()
        syncBattlePause()
      }
    } catch (reason) {
      report(reason instanceof Error ? reason : String(reason))
    } finally {
      if (opening.open) for (const option of factionButtons) option.disabled = false
    }
  }
}

showPoints()
if (!race) {
  campaign.hidden = true
  hotbar.hide()
  hint.hidden = true
  if (!opening.open) opening.showModal()
  for (const option of factionButtons) option.disabled = false
  factionButtons[0].focus()
  performance.mark('faction-ready')
  startSimulation()
} else {
  opening.close()
  if (progress.battle && !unavailableArena) {
    campaign.hidden = true
    hint.hidden = lineDrawn
    hint.classList.toggle('lesson', !lineDrawn)
    void restoreBattle(site, storage?.arena, race)
  } else returnToMap()
}
requestAnimationFrame(render)
