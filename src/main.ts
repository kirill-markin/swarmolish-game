import { lands, races, type Race } from './content/races.ts'
import { adjustDebugPoints, armyFor, hasPurchases, plans, siegeRecruit, victoryPoints, type Rewards } from './progression.ts'
import { lazy, LoadError } from './lazy.ts'
import { createWarmUp, type Calm } from './warm-up.ts'
import type { BattleOutcome } from './battle-result.ts'
import type { WorldMap } from './campaign.ts'
import type { DebugWindow } from './debug.ts'
import { CampaignConflict, freshCampaign, openCampaign } from './campaign-save.ts'
import { moatGeometry, overlapsWater, protectedGround } from './fort.ts'
import { drawHint, eraserHint, lineHint, needsBattleUi, objectives } from './battle-objectives.ts'
import type { HandbookSubject } from './handbook.ts'
import type { battleHint, bindSpells } from './later-battle-ui.ts'
import { LegacyLessonCleanupError, legacyLineDrawn, lineTroops } from './lesson.ts'
import { portrait, type Portraits } from './roster.ts'
import { defenderUnit } from './content/creatures.ts'
import { unit, unitFor } from './content/units.ts'
import { bindHotbar } from './input/hotbar.ts'
import { battleBearings, battlefield, createOpening, type Location } from './generation/campaign-base.ts'
import { generateLevel } from './generation/level.ts'
import { obstruction } from './terrain.ts'
import { bindCamera } from './input/camera.ts'
import { bindBrush, type BrushPreview } from './input/brush.ts'
import { bindBattleAudio } from './battle-audio.ts'
import { badges, badgeSize, badgeTile } from './rendering/sheet.ts'
import { holdGround, prepareGround } from './rendering/grounds.ts'
import { createScene } from './rendering/scene.ts'
import { loadSheet, loadUnits } from './rendering/sheets.ts'
import { portraitSize, starterFrames } from './rendering/unit-sheet.ts'
import { isVictory, radius, siteSpec, stepMs, type GameCommand, type GameSnapshot, type Level, type Point, type Tool, type View } from './world.ts'

const error = document.querySelector<HTMLElement>('#error')!
// Another attempt can clear a failed load. Any other error stays until the page reloads.
let failedLoad = false
function report(reason: Error | string) {
  const retryable = reason instanceof LoadError
  if (retryable && !error.hidden && !failedLoad) return
  failedLoad = retryable
  error.textContent = reason instanceof Error ? reason.message : reason
  document.querySelector('#opening[open]')?.append(error)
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
const loadKingdom = lazy('campaign layout', async () =>
  (await import('./generation/campaign.ts')).createKingdom(progress.seed, progress.layout))
const existingKingdom = progress.owned.length ? await loadKingdom() : undefined
let kingdom = existingKingdom ?? createOpening(progress.seed)
function restoreSite({ col, row }: Pick<Location, 'col' | 'row'>): Location {
  const restored = existingKingdom ? existingKingdom.at(col, row) : kingdom.capital
  if (!restored) throw new Error(`The saved settlement at ${col},${row} is missing from this campaign layout.`)
  return restored
}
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

let worker: Worker
function startSimulation() {
  if (worker) return
  worker = new Worker(new URL('./simulation/worker.ts', import.meta.url), { type: 'module' })
  worker.onerror = event => {
    if (opening.open) for (const button of factionButtons) button.disabled = true
    report(event.message || 'The simulation worker failed to start. Reload the page to try again.')
  }
  worker.onmessage = receive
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
const handbookScreen = lazy('field handbook', () => import('./handbook.ts'))
const laterBattleUi = lazy('battle controls and guidance', () => import('./later-battle-ui.ts'))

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
const handbook = document.querySelector<HTMLDialogElement>('#handbook')!
const handbookStatus = document.querySelector<HTMLElement>('#handbook-status')!
const handbookEntry = document.querySelector<HTMLElement>('#handbook-entry')!
const count = document.querySelector('#count')!
const casualties = document.querySelector('#casualties')!
const hits = document.querySelector('#hits')!
const hint = document.querySelector<HTMLElement>('#hint')!
const action = document.querySelector<HTMLElement>('#action')!
const signal = document.querySelector<HTMLCanvasElement>('#signal')!
const objective = document.querySelector('#objective')!
const opening = document.querySelector<HTMLDialogElement>('#opening')!
const factionButtons = [...opening.querySelectorAll<HTMLButtonElement>('[data-race]')]
const send = (cmd: GameCommand) => worker.postMessage(cmd)

let spells: ReturnType<typeof bindSpells> | undefined
let race = progress.race
let army: ReturnType<typeof armyFor>
let battlePortraits: Portraits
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
}, () => stop(), tool => openHandbook({ kind: 'tool', tool }))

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
let tacticalHint: typeof battleHint | undefined
let received = 0
let drawn = false
let handbookRequest = 0
let answerHandbook: ((snapshot: GameSnapshot) => void) | undefined
let outcome: BattleOutcome | undefined

function footprint(): number {
  return selected === undefined || selected === 'eraser' ? radius : unitFor(army.playerRace, selected).body.radius
}

function trainingBucket(ticks: number | undefined): number | undefined {
  return ticks !== undefined && ticks > 0 ? Math.ceil(ticks * (stepMs / 1000)) : ticks
}

function preview({ x, y }: Point): BrushPreview {
  if (selected === 'eraser') return 'Erase'
  const dryGround = level.biome === 'inferno' ? 'Avoid lava' : 'Draw on land'
  const size = footprint()
  const blocked = obstruction(level, x, y, size)
  if (blocked) return blocked === 'water' ? dryGround : 'Draw on open ground'
  const spec = races[level.race]
  const touches = (point: Point, targetRadius: number) => (point.x - x) ** 2 + (point.y - y) ** 2 < (targetRadius + size) ** 2
  const site = [...level.buildings, ...level.towers].findIndex((p, i) => current?.hp[i] !== 0 && touches(p, siteSpec(level, i).radius))
  if (site >= 0) {
    const kind = site < level.buildings.length ? level.buildings[site].kind ?? 'keep' : level.towers[site - level.buildings.length].kind ?? 'bombard'
    const protectedSite = level.fort?.keep === site
    const reserve = site < level.buildings.length ? -1 : level.guards.findIndex(home => home.reserveFor === site - level.buildings.length)
    if (reserve < 0) return spec.buildings[kind] + (protectedSite ? ' · Draw outside' : ' · Draw nearby')
    const name = defenderUnit(level.guards[reserve].creature, level.race).name
    const bucket = trainingBucket(current?.training[reserve])
    const state = bucket === undefined ? 'training' : bucket === -1 ? 'exit blocked'
      : bucket === 0 ? 'deployed' : `${bucket}s left`
    return { action: `${spec.buildings[kind]} · ${name} · ${state}`, reserve }
  }
  if (current) {
    const index = current.guards.findIndex((guard, i) => guard.hp && !guard.airborne && touches(guard, level.guards[i].creature.body.radius))
    if (index >= 0) return defenderUnit(level.guards[index].creature, level.race).name + ' · Draw nearby'
  }
  const { fort } = level
  if (fort) {
    const moat = moatGeometry(fort, level.buildings[fort.keep])
    if (moat && overlapsWater(moat, x, y, size)) return dryGround
    if (current?.hp[fort.keep] !== 0 && protectedGround(level, x, y, size)) return 'Draw outside'
  }
  return ''
}

function battleUnavailable() {
  return !sessionId || Boolean(outcome) || pageAway || document.hidden || !document.hasFocus()
    || !campaign.hidden || opening.open || menu.open || confirmation.open || training.open || handbook.open
}

function battleBlocked() {
  return battleUnavailable() || picker.open
}

function pauseBattle(request: number | undefined) {
  if (!workerPaused) {
    workerPaused = true
    stop()
    audio.stop()
  }
  send({ type: 'pause', request })
}

function syncBattlePause() {
  if (workerPaused === undefined) return
  const paused = battleBlocked()
  if (paused === workerPaused) return
  if (paused) pauseBattle(undefined)
  else {
    workerPaused = false
    send({ type: 'resume' })
  }
}

function openHandbook(subject: HandbookSubject) {
  if (!current || battleUnavailable()) return
  const battle = sessionId
  const context = { level, army, portraits: battlePortraits }
  cancelRequest()
  const request = ++handbookRequest
  handbookEntry.replaceChildren()
  handbookStatus.textContent = 'Loading entry…'
  const answer = new Promise<GameSnapshot>(resolve => { answerHandbook = resolve })
  handbook.showModal()
  pauseBattle(request)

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
  const { left, top, width, height } = canvas.getBoundingClientRect()
  const subject = scene.inspect((event.clientX - left) * canvas.width / width, (event.clientY - top) * canvas.height / height)
  if (!subject) return
  event.preventDefault()
  openHandbook(subject)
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
  const { bindDebug } = await import('./debug.ts')
  debug = bindDebug(development, {
    getLevel: () => level, jump, replay: reset,
    regenerate: () => load(generateLevel(newSeed(), level.number)),
    change: setting => {
      const bearings = level.seed === site.seed && level.number === site.difficulty ? battleBearings(kingdom, site) : undefined
      load(generateLevel(level.seed, level.number, { ...setting, bearings }))
    },
    win: () => finishBattle('victory'), lose: () => finishBattle('defeat'),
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
  currentArt: async () => { if (race) await loadPortraits(race) },
  laterScreens: [resultsScreen, worldMap, upgradesScreen, handbookScreen, ...development ? [debugWindow] : []],
  victoryMap: async calm => {
    const map = await worldMap()
    if (campaign.hidden) await map.prepare(site, new Map(owned).set(site.id, site), calm)
  },
  nextBattle: async calm => {
    const { trail } = await loadKingdom()
    const next = trail.find(({ id }) => !owned.has(id) && (id !== site.id || !campaign.hidden))
    if (next && race) await prepareBattle(battleAt(next), race, calm)
  },
  laterArt: () => loadSheet('demons'),
  sounds: audio.prepare,
}, paused => {
  if (paused && campaign.hidden) map?.pausePainting()
  else map?.resumePainting()
}, warnInAdvance)

async function loadPortraits(faction: Race): Promise<Portraits> {
  return { bitmap: await loadSheet(`${faction}-portraits`), x: 0, y: 0 }
}

async function battleArt(next: Level, faction: Race, calm: Calm) {
  const starter = next === battles.get(kingdom.capital.id) && !rewards.length
  const scenery = loadSheet(starter ? 'first' : next.race)
  const attacker = loadUnits(faction, starter)
  const units = Promise.all([
    attacker,
    next.guards.length && next.race !== faction ? loadUnits(next.race, false) : undefined,
  ]).then(([player, enemy]) => enemy ? [player, enemy] : [player])
  const portraits = starter ? attacker.then(({ bitmap }): Portraits => ({
    bitmap, x: starterFrames.portraitX - unit.worker * portraitSize, y: starterFrames.height,
  })) : loadPortraits(faction)
  const laterUi = needsBattleUi(next, faction, rewards) ? laterBattleUi() : undefined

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
    const [prepared, pages, icons, ui] = await Promise.all([prepareScenery, prepareUnits, portraits, laterUi])
    return { scenery: prepared, units: pages, portraits: icons, ui }
  } finally {
    preparing = false
  }
}

async function prepareBattle(next: Level, faction: Race, calm: Calm): Promise<void> {
  const ground = prepareGround(next).catch(warnInAdvance)
  await battleArt(next, faction, calm)
  await ground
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
  const initial = objectives(level, undefined)
  keeps.textContent = String(left.keeps)
  guards.textContent = String(left.guards)
  towers.textContent = String(left.towers)
  const tip = teaching() ? lineHint
    : selected === 'eraser' ? eraserHint
      : tacticalHint?.(level, current, army, left) ?? drawHint(current)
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

type BattleArt = Awaited<ReturnType<typeof battleArt>>

async function requestBattle(next: Level, faction: Race, commit: (art: BattleArt) => void): Promise<boolean> {
  hideFailedLoad()
  const request = beginRequest()
  const { signal } = request
  const cancelled = new Promise<undefined>(resolve => signal.addEventListener('abort', () => resolve(undefined), { once: true }))
  try {
    startSimulation()
    const art = await Promise.race([cancelled, battleArt(next, faction, async () => {
      await new Promise(requestAnimationFrame)
      signal.throwIfAborted()
    })])
    if (!art || signal.aborted) return false
    commit(art)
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
  return requestBattle(next, faction, art => showBattle(next, art, faction))
}

function showBattle(next: Level, { scenery, units, portraits, ui }: BattleArt, faction: Race) {
  scene.setSheet(scenery)
  for (const page of units) scene.setUnits(page)
  audio.stop()
  camera.center(next.buildings[0])
  if (army?.playerRace !== faction) {
    document.querySelector('#demo div')!.replaceChildren(...Array.from({ length: lineTroops }, (_, i) => {
      const soldier = portrait(portraits, unit.worker)
      soldier.style.animationDelay = i / 4 + 's'
      return soldier
    }))
    icon.clearRect(0, 0, portraitSize, portraitSize)
    icon.drawImage(portrait(portraits, unit.worker), 0, 0)
  }
  for (const { badge, emblem } of supports) {
    const { u, v } = badgeTile(badge)
    const ctx = emblem.getContext('2d')!
    ctx.clearRect(0, 0, badgeSize, badgeSize)
    ctx.drawImage(scenery, u, v, badgeSize, badgeSize, 0, 0, badgeSize, badgeSize)
  }
  army = armyFor(plans[faction], rewards)
  battlePortraits = portraits
  level = next
  tacticalHint = ui?.battleHint
  drawn = false
  canvas.inert = true
  if (ui) spells ??= ui.bindSpells(spell => {
    if (!battleBlocked()) send({ type: 'cast', spell })
  }, spell => openHandbook({ kind: 'spell', spell }))
  spells?.show(army.spells)
  resize()
  handbook.close()
  if (!campaign.hidden) scene.clear()
  menu.close()
  campaign.hidden = true
  outcome = undefined
  sessionId++
  workerPaused = battleBlocked()
  send({ type: 'load', sessionId, level: { ...level, ...army }, paused: workerPaused })
  if (previous) recycle(previous)
  if (current) recycle(current)
  previous = current = undefined
  battleTitle.textContent = site.name
  const spec = races[level.race]
  document.querySelector('#battlefield')!.textContent = 'Difficulty ' + level.number + ' · ' + spec.name + ' · ' + lands[level.biome]
  document.querySelector('#defenders')!.textContent = [...new Set(level.guards.map(({ creature }) => defenderUnit(creature, level.race).name))].join(' · ')
  count.textContent = casualties.textContent = hits.textContent = '0'
  hotbar.show(faction, army.roster, site.id, portraits)
  hint.classList.remove('playing')
  debug?.showBattle(level)
}

function reset() {
  return load(level)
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
    seed: kingdom.seed, layout: progress.layout, points: upgradePoints, rewards, race, playerColor: progress.playerColor, lineDrawn,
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

function startBattle(destination: Location, faction: Race) {
  const next = battleAt(destination)
  return requestBattle(next, faction, art => {
    race = faction
    site = destination
    showBattle(next, art, faction)
    saveProgress(site)
  })
}

async function train(destination: Location | undefined) {
  if (!race) throw new Error('Choose a faction before preparing an expedition.')
  const faction = race
  if (destination && !owned.size) {
    await startBattle(destination, faction)
    return
  }
  hideFailedLoad()
  const request = beginRequest()
  const factions = hasPurchases(rewards) ? [faction] : Object.keys(races) as Race[]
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
    level: battles.get(destination.id),
    start: (chosen: Race) => { void startBattle(destination, chosen) },
  }
  const preparation = showTree(expedition, faction, rewards, upgradePoints, new Map(portraits), (faction, purchased, balance) => {
    race = faction
    rewards = purchased
    upgradePoints = balance
    warmExpedition(faction)
    saveProgress(null)
    showPoints()
  })
  const checking = expedition && !expedition.level ? checkExpedition(expedition.destination) : undefined
  warmExpedition(faction)
  syncBattlePause()

  async function checkExpedition(destination: Location) {
    // Let the dialog paint before generating a cold battlefield.
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    if (!preparation.isOpen()) return
    let next: Level
    try {
      next = battleAt(destination)
    } catch (reason) {
      preparation.updateReadiness(reason instanceof Error ? reason.message : String(reason))
      warnInAdvance(reason)
      return
    }
    preparation.updateReadiness(next)
    return next
  }

  function warmExpedition(chosen: Race) {
    if (!expedition) return
    warmUp.restart(async calm => {
      if (!preparation.isOpen()) return
      const next = expedition.level ?? await checking
      if (!next) return
      if (checking) await calm()
      if (preparation.isOpen()) await prepareBattle(next, chosen, calm)
    })
  }
}

function returnToMap() {
  cancelRequest()
  hideFailedLoad()
  menu.close()
  canvas.inert = true
  hotbar.hide()
  spells?.hide()
  hint.classList.add('playing')
  campaign.hidden = false
  gear.disabled = false
  showPoints()
  worldMap().then(map => {
    if (campaign.hidden) return
    map.show(lastVictory ?? kingdom.capital)
    if (!sessionId) startGround()
    warmUp.restart(undefined)
  })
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
  handbook.close()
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
  const recruit = points ? siegeRecruit(owned.size + 1, rewards) : undefined
  const recruitName = recruit && unitFor(army.playerRace, recruit.troop).name
  const seconds = Math.floor((current?.tick ?? 0) * stepMs / 1000)
  screen.showBattleResult(site.name, result, points, recruitName, seconds, current, { level, army }, reset, () => {
    if (won) {
      owned.set(site.id, site)
      upgradePoints += points
      if (recruit) rewards = [...rewards, recruit]
      lastVictory = site
    }
    outcome = undefined
    campaign.classList.toggle('conquest', won)
    saveProgress(null)
    returnToMap()
  })
}

function openMenu() {
  if (outcome) return showResult(outcome)
  cancelRequest()
  const onMap = !campaign.hidden
  menu.classList.toggle('on-map', onMap)
  battleTitle.textContent = onMap ? 'World map' : site.name
  menu.showModal()
  syncBattlePause()
}

gear.onclick = openMenu
handbook.querySelector<HTMLButtonElement>('#close-handbook')!.onclick = () => handbook.close()
handbook.onclose = () => {
  if (!handbook.open) answerHandbook = undefined
  syncBattlePause()
}
menu.onclose = confirmation.onclose = training.onclose = picker.onclose = syncBattlePause
if (!('closedBy' in HTMLDialogElement.prototype)) void import('./dialog-dismiss.ts')
document.querySelector('#open-army')!.addEventListener('click', syncBattlePause)
document.querySelector('#reset')!.addEventListener('click', reset)
withdraw.onclick = () => finishBattle('defeat')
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
document.querySelector<HTMLButtonElement>('#reset-progress')!.onclick = showResetConfirmation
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
  if (gear.disabled || opening.open || confirmation.open || training.open || picker.open || handbook.open) return
  if (sessionId && !outcome && campaign.hidden && e.code === 'KeyR') reset()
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

function receive({ data }: MessageEvent<GameSnapshot>) {
  if (data.sessionId !== sessionId || outcome || !campaign.hidden) return recycle(data)
  if (previous) recycle(previous)
  previous = current
  current = data
  if (data.pauseRequest === handbookRequest && handbook.open) {
    answerHandbook?.(data)
    answerHandbook = undefined
  }
  // The simulation has answered, so a stroke now summons troops. scripts/startup.html reads both marks.
  if (!previous) {
    canvas.inert = false
    gear.disabled = false
    performance.mark('battle-playable')
  }
  spells?.update(data)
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

function frameAlpha(time: number): number {
  return Math.min(1, Math.max(0, (time - received) / stepMs))
}

function render(time: number) {
  const focused = !document.hidden && document.hasFocus()
  if (drawn && focused && preloadAudio) {
    preloadAudio = false
    void audio.preload().catch(warnInAdvance)
  }
  camera.update(time)
  if (current && (campaign.hidden || time - received < 850)) {
    scene.draw(view, previous ?? current, current, frameAlpha(time), time)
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
  if (restored) {
    campaign.hidden = true
    hint.hidden = lineDrawn
    hint.classList.toggle('lesson', !lineDrawn)
    void load(restored)
  } else returnToMap()
}
requestAnimationFrame(render)
