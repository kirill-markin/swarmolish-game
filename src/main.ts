import { lands, races, type Race } from './content/races.ts'
import { adjustDebugPoints, armyFor, plans, victoryPoints, type Rewards } from './progression.ts'
import { bindSpells } from './input/spells.ts'
import { lazy, LoadError } from './lazy.ts'
import { createWarmUp, type Calm } from './warm-up.ts'
import type { WorldMap } from './campaign.ts'
import type { DebugWindow } from './debug.ts'
import { CampaignConflict, freshCampaign, openCampaign } from './campaign-save.ts'
import { moatGeometry, overlapsWater, protectedGround } from './fort.ts'
import { battleHint, eraserHint, lineHint, objectives } from './guidance.ts'
import { LegacyLessonCleanupError, legacyLineDrawn, lineTroops } from './lesson.ts'
import { portrait } from './roster.ts'
import { troop } from './content/creatures.ts'
import { bindHotbar } from './input/hotbar.ts'
import { battleBearings, battlefield, createKingdom, type Location } from './generation/campaign.ts'
import { generateLevel } from './generation/level.ts'
import { obstruction } from './terrain.ts'
import { bindCamera } from './input/camera.ts'
import { bindBrush } from './input/brush.ts'
import { bindBattleAudio } from './audio.ts'
import { badges, badgeSize, badgeTile } from './rendering/sheet.ts'
import { prepareGround } from './rendering/grounds.ts'
import { createScene } from './rendering/scene.ts'
import { loadSheet, type SheetName } from './rendering/sheets.ts'
import { isVictory, radius, siteSpec, stepMs, type GameCommand, type GameSnapshot, type Level, type Point, type Tool, type View } from './world.ts'

const error = document.querySelector<HTMLElement>('#error')!
// Another attempt can clear a failed load. Any other error stays until the page reloads.
let failedLoad = false
function report(reason: Error | string) {
  const retryable = reason instanceof LoadError
  if (retryable && !error.hidden && !failedLoad) return
  failedLoad = retryable
  error.textContent = reason instanceof Error ? reason.message : reason
  error.hidden = false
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
    hideSaved = window.setTimeout(() => showSaveStatus('', 'saved'), 2500)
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
const firstSheet = loadSheet('first')
const campaignStore = await openCampaign(seed).catch(error => {
  console.error('Cannot open campaign progress.', { error })
  showSaveStatus('Campaign saves are unavailable. This session’s progress will be lost on reload.', 'error')
})
if (campaignStore?.status === 'invalid') {
  console.error('Cannot read campaign progress.', { error: campaignStore.error })
  showSaveStatus('The saved campaign is unreadable. This session is temporary. Use Reset all progress to start over.', 'error')
}
const storage = campaignStore?.status === 'ready' ? campaignStore : undefined
const progress = storage?.progress ?? temporaryCampaign(seed)

let rewards: Rewards = progress.rewards
let upgradePoints = progress.points
const kingdom = createKingdom(progress.seed)
const restoreSite = ({ col, row }: Pick<Location, 'col' | 'row'>) => kingdom.at(col, row)
const owned = new Map(progress.owned.map(coordinates => {
  const site = restoreSite(coordinates)
  return [site.id, site]
}))
let lastVictory = progress.lastVictory && restoreSite(progress.lastVictory)
let site = progress.battle ? restoreSite(progress.battle) : kingdom.capital
// Prepared battles and replays share the level so its painted ground is reused.
const battles = new Map<number, Level>()
function battleAt(destination: Location) {
  const level = battles.get(destination.id) ?? battlefield(kingdom, destination)
  battles.set(destination.id, level)
  return level
}
const restored = progress.battle ? battleAt(site) : undefined
// The first sheet covers only the first battle with the starting army.
const opening = owned.size || rewards.length ? undefined : restored

let worker: Worker
function startSimulation() {
  if (worker) return
  worker = new Worker(new URL('./simulation/worker.ts', import.meta.url), { type: 'module' })
  worker.onerror = event => report(event.message || 'The simulation worker failed to start.')
  worker.onmessage = receive
}
// A failure here is repeated, and shown, when the player needs the result.
const warnInAdvance = (reason: unknown) => console.warn('Cannot prepare a screen in advance.', { reason })
// Paint and download side by side while the sprites arrive.
if (restored) {
  startSimulation()
  prepareGround(restored).catch(warnInAdvance)
  void loadSheet(sheetName(restored))
}

const campaign = document.querySelector<HTMLElement>('#campaign')!
let map: WorldMap | undefined
const worldMap = lazy('world map', async () => {
  const { bindCampaign } = await import('./campaign.ts')
  map = bindCampaign(kingdom, owned, train)
  return map
})
const upgradesScreen = lazy('upgrades', () => import('./victory.ts'))
if (!progress.battle) worldMap().then(map => map.prepare(lastVictory ?? kingdom.capital, owned, async () => {})).catch(warnInAdvance)

const sprites = await firstSheet
const canvas = document.querySelector<HTMLCanvasElement>('#game')!
const groundCanvas = document.querySelector<HTMLCanvasElement>('#ground')!
let scene: ReturnType<typeof createScene>
const audio = bindBattleAudio()
const icon = document.querySelector<HTMLCanvasElement>('#knight')!.getContext('2d')!
icon.drawImage(sprites, 4 * 32 + 7, 2, 18, 22, 0, 0, 18, 22)
const battleTitle = document.querySelector('#menu-title')!
const resume = document.querySelector<HTMLButtonElement>('#resume')!
const resumeLabel = document.querySelector('#resume-label')!
const withdraw = document.querySelector<HTMLButtonElement>('#withdraw')!
const replay = document.querySelector<HTMLButtonElement>('#replay')!
const keeps = document.querySelector('#keeps')!
const guards = document.querySelector('#guards')!
const towers = document.querySelector('#towers')!
const supports = badges.map(kind => {
  const output = document.querySelector<HTMLOutputElement>('#' + kind)!
  const row = output.parentElement!
  const emblem = row.querySelector('canvas')!
  const { u, v } = badgeTile(kind)
  emblem.getContext('2d')!.drawImage(sprites, u, v, badgeSize, badgeSize, 0, 0, badgeSize, badgeSize)
  return { kind, output, row, emblem }
})
const menu = document.querySelector<HTMLDialogElement>('#menu')!
const confirmation = document.querySelector<HTMLDialogElement>('#reset-confirmation')!
const training = document.querySelector<HTMLDialogElement>('#training')!
const count = document.querySelector('#count')!
const casualties = document.querySelector('#casualties')!
const hits = document.querySelector('#hits')!
const hint = document.querySelector<HTMLElement>('#hint')!
const action = document.querySelector<HTMLElement>('#action')!
const signal = document.querySelector<HTMLCanvasElement>('#signal')!
const objective = document.querySelector('#objective')!
document.querySelector('#demo div')!.append(...Array.from({ length: lineTroops }, (_, i) => {
  const soldier = portrait(sprites, troop.infantry)
  soldier.style.animationDelay = i / 4 + 's'
  return soldier
}))
const send = (cmd: GameCommand) => worker.postMessage(cmd)

const spells = bindSpells(spell => {
  if (!battleBlocked()) send({ type: 'cast', spell })
})
let race: Race = progress.race
let army = armyFor(plans[race], rewards)
let selected: Tool | undefined
let lineDrawn = progress.lineDrawn
const teaching = () => !lineDrawn && selected !== 'eraser'

// The controls below need a battlefield as soon as they are bound.
if (restored) await loadSheet(sheetName(restored))

const hotbar = bindHotbar(sprites, tool => {
  selected = tool
  canvas.inert = false
  canvas.classList.toggle('empty', tool === undefined)
  if (canvas.classList.contains('panning')) camera.setPan(false)
  hint.hidden = tool === undefined
  if (tool === undefined) stop()
  else send({ type: 'select', tool })
  showObjectives()
  refresh()
})

let level: Level
let requested: Level | symbol | undefined
let view: View
let sessionId = 0
let previous: GameSnapshot | undefined
let current: GameSnapshot | undefined
let received = 0
let drawn = false

function preview({ x, y }: Point): string {
  if (selected === 'eraser') return 'Erase'
  const dryGround = level.biome === 'inferno' ? 'Avoid lava' : 'Draw on land'
  const blocked = obstruction(level, x, y, radius)
  if (blocked) return blocked === 'water' ? dryGround : 'Draw on open ground'
  const spec = races[level.race]
  const touches = (point: Point, size: number) => (point.x - x) ** 2 + (point.y - y) ** 2 < (size + radius) ** 2
  const site = [...level.buildings, ...level.towers].findIndex((p, i) => current?.hp[i] !== 0 && touches(p, siteSpec(level, i).radius))
  if (site >= 0) {
    const kind = site < level.buildings.length ? level.buildings[site].kind ?? 'keep' : level.towers[site - level.buildings.length].kind ?? 'bombard'
    const protectedSite = level.fort?.keep === site
    return spec.buildings[kind] + (protectedSite ? ' · Draw outside' : ' · Draw nearby')
  }
  if (current) {
    const index = current.guards.findIndex((guard, i) => guard.hp && touches(guard, level.guards[i].creature.body.radius))
    if (index >= 0) return spec.defenders[level.guards[index].creature.tier].name + ' · Draw nearby'
  }
  const { fort } = level
  if (fort) {
    const moat = moatGeometry(fort, level.buildings[fort.keep])
    if (moat && overlapsWater(moat, x, y, radius)) return dryGround
    if (current?.hp[fort.keep] !== 0 && protectedGround(level, x, y)) return 'Draw outside'
  }
  return ''
}

function battleBlocked() {
  return pageAway || document.hidden || !document.hasFocus()
    || !campaign.hidden || menu.open || confirmation.open || training.open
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
const { stop, refresh, moved } = bindBrush(canvas, battleBlocked, () => view, preview, send, () => {
  if (lineDrawn) return
  lineDrawn = true
  saveProgress(site)
})
const development = import.meta.env.DEV && import.meta.env.VITE_DEBUG !== 'false'
let debug: DebugWindow | undefined
const debugWindow = lazy('debug window', async () => {
  const { bindDebug } = await import('./debug.ts')
  debug = bindDebug(development, {
    getLevel: () => level, jump, replay: reset,
    regenerate: () => load(generateLevel(newSeed(), level.number)),
    change: setting => {
      const bearings = level.seed === site.seed && level.number === site.difficulty ? battleBearings(kingdom, site) : undefined
      load(generateLevel(level.seed, level.number, { ...setting, bearings }))
    },
    win: winBattle, lose: withdrawBattle,
    adjustPoints: delta => {
      upgradePoints = adjustDebugPoints(upgradePoints, delta)
      saveProgress(campaign.hidden ? site : null)
      showPoints()
    },
  })
  debug.showPoints(upgradePoints)
  debug.showBattle(campaign.hidden ? level : undefined)
  return debug
})

const warmUp = createWarmUp({
  humanSheet: () => loadSheet('humans'),
  laterScreens: [async () => startSimulation(), worldMap, upgradesScreen, ...development ? [debugWindow] : []],
  victoryMap: async calm => {
    const map = await worldMap()
    if (campaign.hidden) await map.prepare(site, new Map(owned).set(site.id, site), calm)
  },
  nextBattle: async calm => {
    const next = kingdom.trail.find(({ id }) => !owned.has(id) && (id !== site.id || !campaign.hidden))
    if (next) await prepareBattle(next, calm)
  },
  demonSheet: () => loadSheet('demons'),
  sounds: audio.prepare,
}, paused => {
  if (paused && campaign.hidden) map?.pausePainting()
  else map?.resumePainting()
}, warnInAdvance)

// Never saves, because the player may still choose another battle.
async function prepareBattle(destination: Location, calm: Calm): Promise<void> {
  const next = battleAt(destination)
  const [sheet] = await Promise.all([loadSheet(sheetName(next)), prepareGround(next)])
  await calm()
  scene ??= createScene(canvas, groundCanvas)
  do await calm()
  while (!scene.prepareSheet(sheet))
}

function recycle(snapshot: GameSnapshot) {
  const buffer = snapshot.data.buffer
  worker.postMessage({ type: 'recycle', buffer }, [buffer])
}

function resize() {
  stop()
  view = camera.resize(level)
  scene.resize(view, level)
}

function showObjectives() {
  const left = objectives(level, current)
  keeps.textContent = String(left.keeps)
  guards.textContent = String(left.guards)
  towers.textContent = String(left.towers)
  const tip = teaching() ? lineHint
    : selected === 'eraser' ? eraserHint
      : battleHint(level, current, army.roster, left)
  for (const { kind, row, output, emblem } of supports) {
    row.hidden = !objectives(level, undefined)[kind]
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

function sheetName(battle: Level): SheetName {
  return battle === opening && !rewards.length ? 'first' : battle.race
}

// Resolves to undefined if the player chose something else during the wait.
async function requestSheet(next: Level): Promise<ImageBitmap | undefined> {
  hideFailedLoad()
  requested = next
  const sheet = await loadSheet(sheetName(next)).catch(reason => {
    if (requested === next) throw reason
    console.warn('Cannot load the sprites of an abandoned battle', reason)
  })
  if (!sheet || requested !== next) return
  requested = undefined
  hideFailedLoad()
  return sheet
}

async function load(next: Level) {
  const sheet = await requestSheet(next)
  if (sheet) showBattle(next, sheet)
}

function showBattle(next: Level, sheet: ImageBitmap) {
  startSimulation()
  scene ??= createScene(canvas, groundCanvas)
  scene.setSheet(sheet)
  audio.stop()
  camera.center(next.buildings[0])
  level = next
  drawn = false
  army = armyFor(plans[race], rewards)
  spells.show(army.spells)
  resize()
  if (!campaign.hidden) scene.clear()
  menu.close()
  campaign.hidden = true
  workerPaused = battleBlocked()
  send({ type: 'load', sessionId: ++sessionId, level: { ...level, ...army }, paused: workerPaused })
  if (previous) recycle(previous)
  if (current) recycle(current)
  previous = current = undefined
  battleTitle.textContent = site.name
  withdraw.hidden = owned.size === 0
  const spec = races[level.race]
  document.querySelector('#battlefield')!.textContent = 'Difficulty ' + level.number + ' · ' + spec.name + ' · ' + lands[level.biome]
  document.querySelector('#defenders')!.textContent = spec.defenders
    .filter((_, tier) => level.guards.some(g => g.creature.tier === tier)).map(d => d.name).join(' · ')
  count.textContent = casualties.textContent = hits.textContent = '0'
  hotbar.show(army.roster, site.id)
  hint.classList.remove('playing', 'waiting')
  debug?.showBattle(level)
}

function reset() {
  load(level)
}

function jump(number: number) {
  load(generateLevel(level.seed, number))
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
  void storage.save({
    seed: kingdom.seed, points: upgradePoints, rewards, race, lineDrawn,
    owned: Array.from(owned.values(), coordinates), lastVictory: lastVictory && coordinates(lastVictory),
    battle: battle && coordinates(battle),
  }).then(() => {
    if (saving === latestSave) showSaveStatus('Campaign saved.', 'saved')
  }, error => {
    console.error('Cannot save campaign progress.', { error })
    if (saving !== latestSave) return
    showSaveStatus(error instanceof CampaignConflict
      ? 'Campaign data changed in another tab or was cleared. Reload to continue saving.'
      : 'Campaign progress could not be saved. Check your browser’s site data settings.', 'error')
  })
  if (!requestedPersistence && navigator.userActivation?.isActive && navigator.storage?.persist) {
    requestedPersistence = true
    void navigator.storage.persist().catch(error => {
      console.warn('Cannot request persistent browser storage.', { error })
    })
  }
}

async function startBattle(destination: Location) {
  const next = battleAt(destination)
  const sheet = await requestSheet(next)
  if (!sheet) return
  site = destination
  saveProgress(site)
  showBattle(next, sheet)
}

async function train(destination: Location | undefined) {
  requested = undefined
  if (destination && !owned.size) {
    startBattle(destination)
    return
  }
  hideFailedLoad()
  if (destination) warmUp.restart(calm => prepareBattle(destination, calm))
  const request = requested = Symbol('upgrades')
  const { showTree } = await upgradesScreen()
  // The player chose something else during the wait.
  if (requested !== request || menu.open) return
  requested = undefined
  const expedition = destination && {
    destination,
    start: () => startBattle(destination),
  }
  showTree(expedition, race, rewards, upgradePoints, sprites, (faction, purchased, balance) => {
    race = faction
    rewards = purchased
    upgradePoints = balance
    saveProgress(null)
    showPoints()
  })
  syncBattlePause()
}

function returnToMap() {
  requested = undefined
  hideFailedLoad()
  menu.close()
  canvas.inert = true
  hotbar.hide()
  spells.hide()
  hint.classList.remove('waiting')
  hint.classList.add('playing')
  campaign.hidden = false
  showPoints()
  worldMap().then(map => {
    if (campaign.hidden) return
    map.show(lastVictory ?? kingdom.capital)
    warmUp.restart(undefined)
  })
  syncBattlePause()
  debug?.showBattle(undefined)
}

function winBattle() {
  upgradePoints += victoryPoints(site, owned)
  owned.set(site.id, site)
  lastVictory = site
  campaign.classList.add('conquest')
  saveProgress(null)
  returnToMap()
}

function withdrawBattle() {
  campaign.classList.remove('conquest')
  saveProgress(null)
  returnToMap()
}

function openMenu() {
  const onMap = !campaign.hidden
  menu.classList.toggle('on-map', onMap)
  battleTitle.textContent = onMap ? 'World map' : site.name
  resumeLabel.textContent = onMap ? 'Close' : 'Resume'
  menu.showModal()
  syncBattlePause()
}

document.querySelector('#gear')!.addEventListener('click', openMenu)
resume.onclick = () => menu.close()
menu.onclose = confirmation.onclose = training.onclose = syncBattlePause
document.querySelector('#reset')!.addEventListener('click', reset)
withdraw.onclick = withdrawBattle
document.querySelector('#upgrades')!.addEventListener('click', () => train(undefined))
replay.onclick = () => {
  if (lastVictory) startBattle(lastVictory)
}

const cancelReset = document.querySelector<HTMLButtonElement>('#cancel-reset')!
const confirmReset = document.querySelector<HTMLButtonElement>('#confirm-reset')!
const resetError = document.querySelector<HTMLElement>('#reset-error')!
document.querySelector('#reset-progress')!.addEventListener('click', () => {
  resetError.textContent = ''
  confirmation.showModal()
  syncBattlePause()
})
cancelReset.onclick = () => confirmation.close()
confirmation.oncancel = event => {
  if (confirmReset.disabled) event.preventDefault()
}
confirmReset.onclick = async () => {
  if (!campaignStore) {
    resetError.textContent = 'Campaign storage is unavailable. Reload to try again.'
    return
  }
  // A battle still waiting for its downloads would save over the reset.
  requested = undefined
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
  if (confirmation.open) return
  if (campaign.hidden && e.code === 'KeyR') reset()
  if (menu.open || e.shiftKey) return
  if (e.code === 'Escape') {
    if (document.querySelector('dialog[open]')) return
    e.preventDefault()
    openMenu()
  }
  if (!campaign.hidden) return
  spells.activate(e.code)
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code)
  if (digit) hotbar.activate(digit[1])
})
window.addEventListener('keydown', e => {
  if (e.repeat || e.metaKey || document.querySelector('dialog[open]')) return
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

function receive({ data }: MessageEvent<GameSnapshot>) {
  if (data.sessionId !== sessionId || !campaign.hidden) return recycle(data)
  if (previous) recycle(previous)
  previous = current
  current = data
  // The simulation has answered, so a stroke now summons troops. scripts/startup.html reads both marks.
  if (!previous) performance.mark('battle-playable')
  spells.update(data)
  if (previous && !battleBlocked()) audio.damage(previous.impacts, data.impacts)
  const enemiesChanged = !previous || data.hp.some((life, i) => !life && previous!.hp[i])
    || data.guards.some((g, i) => Boolean(g.hp) !== Boolean(previous!.guards[i].hp))
  const guardsMoved = data.guards.some((g, i) => g.hp && (g.x !== previous?.guards[i].x || g.y !== previous?.guards[i].y))
  // Advice is hidden during combat. Recheck support when the field clears and guards return home.
  const updateAdvice = !data.count && (previous?.count || guardsMoved
    || data.repairBudget.some((budget, i) => !budget && previous?.repairBudget[i]))
  if (enemiesChanged || updateAdvice || (data.casualties && !previous?.casualties)) showObjectives()
  if (enemiesChanged || guardsMoved) refresh()
  received = performance.now()
  if (data.count !== previous?.count) count.textContent = String(data.count)
  if (data.casualties !== previous?.casualties) casualties.textContent = String(data.casualties)
  if (data.hits !== previous?.hits) hits.textContent = String(data.hits)
  if (isVictory(data)) winBattle()
  hint.classList.toggle('playing', !campaign.hidden || (data.count > 0 && !teaching()))
}

function render(time: number) {
  camera.update(time)
  if (current && (campaign.hidden || time - received < 850)) {
    const alpha = Math.min(1, Math.max(0, (time - received) / stepMs))
    scene.draw(view, previous ?? current, current, alpha, time)
    if (!drawn) {
      drawn = true
      performance.mark('battle-drawn')
      warmUp.restart(undefined)
    }
  }
  // A battle that is still opening comes first.
  if (drawn || !campaign.hidden) warmUp.frame(time, !document.hidden && document.hasFocus())
  requestAnimationFrame(render)
}

if (restored) {
  showPoints()
  load(restored)
} else returnToMap()
requestAnimationFrame(render)
