import * as text from './locale/en/game.ts'
import type { battleAutosave } from './battle-autosave.ts'
import type { LiveBattle } from './live-save.ts'
import { createWand, type WizardPose } from './input/wand.ts'
import { countAction } from './play-metrics.ts'
import type { DisasterView } from './rendering/disaster-frame.ts'
import { wizardFrame } from './rendering/wizard-frame.ts'
import { openingWizard, inWizardRange, wizardMaxHp, wizardHealth } from './wizard.ts'
import { createKingdomStats } from './kingdom-stats.ts'
import { startAnalytics, setPlaying, track, trackFailure } from './analytics.ts'
import { createGameMetrics } from './game-metrics.ts'
import { preferences, restorePreferences } from './preferences.ts'
import type { Town } from './kingdom.ts'
import type { Race } from './content/races.ts'
import { adjustDebugPoints, armyFor, bonusCapture, openingMilestones, rewardKey, starterSlot, victoryPoints, type Reward, type Rewards } from './progression.ts'
import { lazy, LoadError } from './lazy.ts'
import type { createWarmUp, Calm } from './warm-up.ts'
import type { WorldMap } from './campaign.ts'
import type { bindGameMenu } from './game-menu.ts'
import { gameModes } from './game-mode.ts'
import { CampaignConflict, freshCampaign, openCampaign, UnsupportedCampaignSave } from './campaign-save.ts'
import { bindNotifications, bindSaveIndicator } from './notifications.ts'
import { openingHint, type Hint } from './battle-objectives.ts'
import { bindBackdropDismiss } from './dialog-dismiss.ts'
import type { HandbookSubject } from './handbook.ts'
import { isKingdomCast, isSpell, type KingdomCast } from './input/hotbar-layout.ts'
import { bindGameKeys, type ControlCommand } from './input/commands.ts'
import { lessonPhase, lessons, onboardingControls, restoreOnboardings, saveOnboardings, skippedOnboardings, westernVillageId, type Lesson, type Onboardings } from './onboarding.ts'
import { demoTroops, drawGoal, eraseGoal } from './lesson.ts'
import { portrait, type Portraits } from './roster.ts'
import { armyRaces, armyUnit, armyUnitFor } from './content/units.ts'
import { armyPicker, bindHotbar } from './input/hotbar.ts'
import { wizardActions } from './wizard-actions.ts'
import { capitalSite, type Location } from './generation/campaign-base.ts'
import { ground } from './content/ground.ts'
import { firstBattle, openingSize, worldVersion } from './generation/opening-level.ts'
import { obstruction } from './terrain.ts'
import { measureBrush } from './brush-metrics.ts'
import { bindBrush, brushAction, type BrushCommand, type BrushPreview } from './input/brush.ts'
import { startAudio } from './audio-start.ts'
import { groundCenter, obstacleRow } from './rendering/landscape-layout.ts'
import { holdGround } from './rendering/grounds.ts'
import { createScene } from './rendering/scene.ts'
import { loadSheet, loadUnits } from './rendering/sheets.ts'
import { resolveBattleInput, type BattleInput } from './simulation/battle-input.ts'
import { bindSimulation, openingAssets } from './simulation/worker-client.ts'
import { isClearing, needsDefenses } from './simulation/worker-protocol.ts'
import type { GameCommand, SimulationCommand } from './simulation/worker-save.ts'
import type { SimulationFrame } from './simulation/worker.ts'
import { isVictory, levelViewport, projection, pursuitRadius, radius, stepMs, type GameSnapshot, type Level, type Point, type Tool, type View } from './world.ts'

const error = document.querySelector<HTMLElement>('#error')!
// Another attempt can clear a failed load. Any other error stays until the page reloads.
let failedLoad = false
function report(reason: Error | string, retry?: () => void) {
  trackFailure(reason instanceof LoadError ? 'load' : 'runtime', reason)
  showFailure(reason, retry)
}
function prepareFeedback() {
  if (import.meta.env.VITE_SWARM_FEEDBACK === 'true') void import('./feedback.ts').catch(console.warn)
}
function showFailure(reason: Error | string, retry?: () => void) {
  const retryable = reason instanceof LoadError
  if (retryable && !error.hidden && !failedLoad) return
  failedLoad = retryable
  error.querySelector('#error-message')!.textContent = reason instanceof Error ? reason.message : reason
  const retryButton = error.querySelector<HTMLButtonElement>('#retry-battle')!
  retryButton.onclick = retry ?? null
  retryButton.hidden = !retry
  error.hidden = false
  prepareFeedback()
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

window.addEventListener('error', event => showFailure(event.message))
window.addEventListener('unhandledrejection', ({ reason }) => showFailure(reason instanceof Error ? reason : String(reason)))

let pageAway = false
let resumeRequired = false
let workerPaused: boolean | undefined
let aim: ReturnType<typeof import('./input/spell-aim.ts').aimSpell | typeof import('./input/kingdom-aim.ts').aimKingdom | WorldMap['wizard']['aimMove']> | undefined
let townPrompt = false
let kingdomControls: import('./journal-controls.ts').KingdomControls
function pauseGame() {
  resumeRequired = true
  if (workerPaused !== undefined && holding()) stop()
  aim?.cancelPress()
  syncBattlePause()
}
window.addEventListener('pagehide', () => {
  pageAway = true
  pauseGame()
})
window.addEventListener('blur', pauseGame)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseGame()
  else syncBattlePause()
})
window.addEventListener('pageshow', () => {
  pageAway = false
  syncBattlePause()
})

const notification = document.querySelector<HTMLElement>('#notification')!
const notices = bindNotifications(notification)
const quill = document.querySelector<HTMLElement>('#saving')!
const saveIndicator = bindSaveIndicator(quill)

function showSaveError(message: string, cause: unknown) {
  if (message) trackFailure('save', cause)
  for (const notice of document.querySelectorAll<HTMLElement>('[data-save-status]')) {
    notice.textContent = message
  }
}

const seed = newSeed()
const campaignStore = await openCampaign(seed).catch(error => {
  console.error('Cannot open campaign progress.', { error })
  showSaveError(error instanceof UnsupportedCampaignSave
    ? error.message : text.temporaryCampaign, error)
  document.querySelector<HTMLButtonElement>('#reload-campaign')!.hidden = false
})
if (campaignStore?.status === 'invalid') {
  console.error('Cannot read campaign progress.', { error: campaignStore.error })
  showSaveError(text.unreadableCampaign, campaignStore.error)
}
const storage = campaignStore?.status === 'ready' ? campaignStore : undefined
const metrics = import.meta.env.VITE_SWARM_ANALYTICS === 'true' ? createGameMetrics(track, setPlaying) : undefined
let welcoming = false
let feedbackOpen = false
let victory = false
startAnalytics(storage?.runId, !!storage && !storage.firstVisit, storage?.imported === true, open => {
  welcoming = open
  syncBattlePause()
}, metrics?.reset, () => workerPaused === undefined ? undefined : {
  frame: current, site: site.id, owned, points: upgradePoints, questTracked: !!trackedQuest,
  lesson: controls.step, overview: !drawingScale, defeated: !wizardHp, victory,
})
let autosave: ReturnType<typeof battleAutosave> | undefined
const live = storage?.live
const stats = createKingdomStats(storage?.runId, (key, value) => {
  metrics?.observe(key, value)
  if (preferences.volume && key.startsWith('summoned:')) audio.player?.action('summon')
})
window.addEventListener('pagehide', stats.flush)
document.addEventListener('visibilitychange', () => { if (document.hidden) stats.flush() })
restorePreferences()
const progress = storage?.progress ?? freshCampaign(seed, false)
const layout = progress.layout
let scars = progress.scars
let towns = progress.towns ?? []
let conversionReady = progress.conversionReady ?? 0
let conquestRace = progress.conquestRace
const foundations: import('./kingdom-events.ts').Foundation[] = []
let sacrifice: Town | undefined
let townRevision = 0
let pendingCatastrophe = false
let disasterView: DisasterView | undefined
let needsSnapshot = false

let rewards: Rewards = progress.rewards
let openingMilestone = progress.openingMilestone
let upgradePoints = progress.points
const loadKingdom = lazy(text.campaignResource, async () =>
  (await import('./generation/campaign.ts')).createKingdom(progress.seed, progress, storage?.arena))
const existingKingdom = scars?.length || towns.length || progress.owned.some(({ col, row }) => col || row)
  || rewards.some(r => r.kind === 'ability' && r.id === 'borderlands') || progress.battle?.col || progress.battle?.row
  ? await loadKingdom() : undefined
const kingdom = existingKingdom ?? { seed: progress.seed, capital: capitalSite(progress.seed) }
function restoreSite({ col, row }: Pick<Location, 'col' | 'row'>): Location {
  const restored = existingKingdom ? existingKingdom.at(col, row) : col === 0 && row === 0 ? kingdom.capital : undefined
  if (!restored) throw new Error(text.missingSettlement(col, row))
  return restored
}
const owned = new Map(progress.owned.map(coordinates => {
  const site = restoreSite(coordinates)
  return [site.id, site]
}))
let presence = existingKingdom?.townPresence(towns, armyFor(rewards, towns).abilities)
let plannedWorld = existingKingdom
let lastVictory = progress.lastVictory && restoreSite(progress.lastVictory)
let site = progress.battle ? restoreSite(progress.battle) : lastVictory ?? kingdom.capital
let pending = restoreOnboardings(progress)
let trackedQuest = progress.trackedQuest
let upgradeGoal = progress.upgradeGoal
let questLog: ReturnType<typeof import('./quest-log.ts').createQuestLog> | undefined
let savedCounts = progress.questCounts
let journal: ReturnType<typeof import('./journal-controls.ts').bindJournal> | undefined
const start = openingWizard(innerWidth, innerHeight, storage?.arena?.version ?? worldVersion)
let wizard = live?.simulation.wizard ?? (pending.wizard && pending.capture && !owned.size ? start : progress.wizard ?? start)
let wizardHp = live?.simulation.wizardLife?.hp ?? progress.wizardHp ?? wizardMaxHp
let phoenixUsed = live?.simulation.wizardLife?.phoenixUsed || progress.phoenixUsed
const wand = createWand()
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const wizardPose: WizardPose = { ...wizard, frame: 0, facing: wizardFrame.initialFacing }
let wizardDirty = false
function saveWizard() {
  if (wizardDirty) saveProgress(checkpointSite)
}
window.addEventListener('pagehide', saveWizard)
document.addEventListener('visibilitychange', () => { if (document.hidden) saveWizard() })

function syncWizard(hp?: number, abilities?: Level['abilities']) {
  send({ type: 'wizard', point: wizard, vulnerable: controls.moveWizard, hp, abilities, phoenixUsed })
}

function walkWizard(point: Point, arrived: boolean) {
  wizard = point
  wizardDirty = true
  syncWizard()
  map!.strays.setWizard(point)
  if (!changing) field?.follow(point)
  aim?.paint?.()
  refresh()
  if (!arrived) return
  autosave?.changed()
  if (map!.wizard.atTarget()) {
    map!.wizard.guide(undefined)
    completeLesson('wizard')
  } else saveWizard()
}

let checkpointSite = progress.battle ? site : null

// Keep the painted ground for recently visited settlements.
const battles = new Map<number, Level>()
const restoredLayouts = new Map<number, Level>()
function emptyDistrict({ seed, race, biome }: Location): Level {
  // Keep a light anchor for the country renderer when no settlement remains in view.
  return { seed, race, biome, version: worldVersion, number: 1, ...openingSize,
    buildings: [], towers: [], guards: [], reserveTicks: [] }
}

async function battleAt(destination: Location, beforeDispatch?: () => void): Promise<Level> {
  const { id } = destination
  if (scars?.length && (await loadKingdom()).scarred(destination)) return emptyDistrict(destination)
  const generation = scars?.length, revision = townRevision
  const cached = restoredLayouts.get(id) ?? battles.get(id)
  if (cached) return cached
  const world = id === 0 && !destination.town ? undefined : await loadKingdom()
  beforeDispatch?.()
  const next = world ? await world.district(destination) : firstBattle(progress.seed, layout, progress.mode)
  if (generation !== scars?.length || revision !== townRevision) return battleAt(destination, beforeDispatch)
  if (battles.size >= 8) battles.delete(battles.keys().next().value!)
  battles.set(id, next)
  return next
}
let activeBattle: { siteId: number, arena: Level, recorded?: Level } | undefined =
  storage?.arena && { siteId: site.id, arena: storage.arena }

let simulation: ReturnType<typeof bindSimulation>
function startSimulation() {
  if (simulation) return simulation
  const worker = new Worker(new URL('./simulation/worker.ts', import.meta.url), { type: 'module' })
  return simulation = bindSimulation(worker, receive, (event, failure) => {
    event.preventDefault()
    trackFailure('worker', event)
    showFailure(failure)
  }, { seed: progress.seed, footprints: existingKingdom?.footprints ?? [] })
}
// A failure here is repeated, and shown, when the player needs the result.
const warnInAdvance = (reason: unknown) => console.warn('Cannot prepare a screen in advance.', { reason })
const campaign = document.querySelector<HTMLElement>('#campaign')!
let playerColor = progress.playerColor
campaign.style.setProperty('--player-color', playerColor)
const gear = document.querySelector<HTMLButtonElement>('#gear')!
let map: WorldMap | undefined
let field: ReturnType<WorldMap['createBattlefield']> | undefined
const mapScreen = lazy(text.mapResource, async () => {
  const { bindCampaign, battleAutosave, switchDebugFaction, bindJournal, kingdomMagic, createQuestLog } = await import('./campaign.ts')
  map = bindCampaign(kingdom.capital, layout, owned, () => level, moveCamera, () => stop(), report, completeLesson, send, stats, togglePause,
    { start, pose: wizardPose, order() {
      resumeForCommand()
      audio.player?.action('order')
    }, route: async (from, to) => (await loadKingdom()).wizardRoute(from, to),
      moved: walkWizard, notice: notices.add }, id => journal!.openTown(id), () => refreshPresence(army), () => towns)
  if (presence) map.strays.setPresence(presence)
  if (live) {
    const savedArmy = armyFor(rewards, towns)
    map.strays.equip(savedArmy.roster[0], savedArmy.abilities, savedArmy.upgrades, savedArmy.bonuses)
    map.strays.restore(live.country)
    map.restoreBuildings(live.simulation.conditions)
    live.country = new Float64Array()
    live.simulation.conditions.clear()
  }
  if (gameModes[progress.mode].starterVillage) {
    questLog = createQuestLog(progress, stats.totals, () => plannedWorld?.plan.sites ?? [], owned, {
      award(points) {
        upgradePoints += points
        if (points) showPoints()
        return upgradePoints
      },
      notice: notices.add,
      announceFinal: () => journal!.announceFinal(),
      show(id) {
        trackedQuest = id
        journal!.showQuest(id)
      },
    })
    trackedQuest = questLog.open(trackedQuest)
  }
  if (storage) {
    async function saveBattle(state: LiveBattle) {
      if (!needsSnapshot && questLog?.counts === savedCounts) return storage!.saveBattle(state)
      if (!await saveProgress(checkpointSite, state)) throw new Error(text.saveSnapshot)
    }
    autosave = battleAutosave(simulation, map.strays, () => erasedTroops, () => army, saveBattle, error => {
      if (error instanceof CampaignConflict) autosave?.stop()
      console.error('Cannot save live battles.', { error })
      showSaveError(error instanceof CampaignConflict ? text.changedCampaign
        : text.battleSaveError, error)
    })
    if (current) autosave.observe(current)
  }
  kingdomControls = kingdomMagic({
    map, owned, notice: notices.add, world: () => plannedWorld!, army: () => army,
    progress: () => ({ towns, points: upgradePoints, conversionReady, conquestRace, tick: current?.summonTick ?? 0 }),
    setConquestRace(race) {
      if (conquestRace === race) return
      conquestRace = race
      if (current) hotbar.update(current)
      track('conquest_faction_changed', { faction: race ?? 'off' })
      saveProgress(checkpointSite)
    },
    async govern(town) {
      const { governedTowns } = await kingdomEvents()
      needsSnapshot = !!storage
      updateTowns(governedTowns(plannedWorld!, towns, town))
      map!.refreshMarkers()
      await reloadTownBattle()
    },
    async begin(action) {
      if (changing || !wizardHp || !current) {
        notices.add(text.waitUpgrade)
        return false
      }
      try {
        await pauseForArmy()
        await autosave?.hold()
        if (action.kind === 'raise' || action.kind === 'convert') {
          await Promise.all([simulation.prepareDefenses(), laterBattleUi(), loadSheet(action.race)])
        }
        return true
      } catch (error) {
        autosave?.release()
        finishArmyChange()
        throw error
      }
    },
    end() {
      autosave?.release()
      finishArmyChange()
    },
    async rebuild(town, next, cost, ready) {
      await rebuildTown(town, next)
      conversionReady = ready
      upgradePoints -= cost
      showPoints()
      await reloadTownBattle()
    },
    async save() {
      if (storage) await saveLiveProgress()
    },
    aim(spell, id) {
      if (selectKingdom(spell, id)) track('tool_selected', { tool: spell, via: 'journal' })
    },
    pause() {
      townPrompt = true
      syncBattlePause()
      return simulation.drain()
    },
    resume(cast) {
      townPrompt = false
      if (cast) resumeForCommand()
      resumeView()
    },
  })
  journal = bindJournal(journalDialog, map, worldMap, stats, owned, !!questLog,
    () => questLog?.list() ?? [], notices.add, () => armyFor(rewards, towns), prepareTree, () => {
      syncBattlePause()
      field?.suspend()
      return simulation.drain()
    }, resumeView, completeLesson, changeStar, report, kingdomControls)
  journal.showPoints(upgradePoints, upgradeGoal, rewards)
  journal.showQuest(trackedQuest)
  journal.showStep(controls.step)
  map.setControls(controls)
  guideHome()
  refreshDebug = setupDebug(map, switchDebugFaction)
  if (level && controls.step) showLesson()
  return map
})
const worldMap = lazy(text.worldResource, async () => {
  const [atlas, world] = await Promise.all([mapScreen(), loadKingdom()])
  async function prepare() {
    const [ui] = await Promise.all([laterBattleUi(), simulation.prepareDefenses()])
    battleUi = ui
  }
  field = atlas.createBattlefield({ world, scene, strays: atlas.strays, owned, restoredLayouts, restoredMagic: live?.simulation.worldMagic, send, source: battleAt, prepare,
    tool: () => selected, report, changed: syncBattlePause, checkpoint, capture })
  plannedWorld = world
  if (current) field.observe(current)
  atlas.connect(world)
  if (level && !owned.has(site.id)) void world.approach(site, level).catch(warnInAdvance)
  return atlas
})
const upgradesScreen = lazy(text.upgradesResource, async () => {
  const [{ showTree }, demons, humans] = await Promise.all([
    import('./victory.ts'), loadPortraits('demons'), loadPortraits('humans'),
  ])
  return { showTree, portraits: { demons, humans } }
})
const handbookScreen = lazy(text.fieldResource, () => import('./handbook.ts'))
const laterBattleUi = lazy(text.defensesResource, () => import('./later-battle-ui.ts'))
const recruitJobs = lazy(text.recruitResource, () => import('./content/unit-jobs.ts'))

const canvas = document.querySelector<HTMLElement>('#game')!
const actors = document.querySelector<HTMLCanvasElement>('#actors')!
if (metrics) actors.addEventListener('webglcontextlost', () => trackFailure('render', undefined))
const groundCanvas = document.querySelector<HTMLCanvasElement>('#ground')!
let scene: ReturnType<typeof createScene>
const audio = startAudio({
  camera: () => ({ site, view: screenView, width: innerWidth, overview: !drawingScale, frame: current }),
  district: id => field!.districts.get(id)!.site, world: loadKingdom,
  collect: enabled => simulation?.send({ type: 'sounds', enabled }),
  away: () => workerPaused === undefined || away(),
  // Legendary spells keep animating on the map while the worker reloads affected districts.
  paused: () => resumeRequired || picker.open || gamePaused() || drawingScale && (!drawn || !!changing),
})
const startGround = holdGround()
let preloadAudio = true
const phoneNotice = document.querySelector<HTMLDialogElement>('#phone-notice')!
const fall = document.querySelector<HTMLDialogElement>('#wizard-fall')!
const defeat = document.querySelector<HTMLDialogElement>('#defeat')!
const menu = document.querySelector<HTMLDialogElement>('#menu')!
const menuBody = document.querySelector<HTMLElement>('#menu-body')!
const menuStatus = document.querySelector<HTMLElement>('#menu-load')!
const confirmation = document.querySelector<HTMLDialogElement>('#reset-confirmation')!
const eraseProgress = campaignStore ? async () => {
  cancelRequest()
  const seed = newSeed()
  await campaignStore.reset(seed === kingdom.seed ? (seed + 1) >>> 0 : seed)
  autosave?.stop()
  track('campaign_reset', { reason: defeat.open ? 'defeat' : victory ? 'victory' : 'settings' })
  stats.reset()
  location.reload()
} : undefined

const fallScene = lazy(text.wizardResource, () => import('./rendering/defeat.ts'))
function prepareFall() {
  void fallScene().then(scene => scene.prepareFall(loadSheet)).catch(warnInAdvance)
}

function beginFall() {
  cancelRequest()
  syncBattlePause()
  field?.suspend()
  const frozenAt = performance.now()
  if (current) current.wizardHp = 0
  fall.showModal()
  void fallScene().then(scene => {
    scene.playFall(fall, wizardPose.facing, () => !pageAway, focus => map?.focusWizard(wizard, focus).zoom,
      facing => drawBattle(frozenAt, facing === undefined ? undefined : { ...wizard, facing, frame: 0 }), showDefeat)
    return scene.prepareFall(loadSheet)
  }, error => {
    fall.close()
    showDefeat()
    report(error)
  }).catch(warnInAdvance)
}

function showDefeat() {
  const restart = defeat.querySelector<HTMLButtonElement>('#start-over')!
  restart.onclick = async () => {
    if (!storage || !eraseProgress) return location.reload()
    restart.disabled = true
    try {
      await eraseProgress()
    } catch (error) {
      console.error('Cannot restart the campaign.', { error })
      showSaveError(error instanceof CampaignConflict ? text.changedBeforeReset
        : text.restartFailed, error)
      restart.disabled = false
    }
  }
  defeat.oncancel = event => event.preventDefault()
  defeat.showModal()
}

let gameMenu: ReturnType<typeof bindGameMenu> | undefined
const menuScreen = lazy(text.gameResource, async () => {
  const { bindGameMenu } = await import('./game-menu.ts')
  return gameMenu = bindGameMenu(menuBody, confirmation, audio, eraseProgress,
    playerColor, color => {
      playerColor = color
      campaign.style.setProperty('--player-color', color)
      saveProgress(checkpointSite)
    },
    () => ({ pending, fireballOwned: army?.spells.has('fireball') ?? false, questUnavailable: !!trackedQuest || owned.has(westernVillageId) }),
    gameModes[progress.mode].onboarding ? setLesson : undefined, storage && {
      storage, stats,
      async hold() {
        await mapScreen()
        field?.suspend()
        await simulation.drain()
        if (changing || requested || !wizardHp) throw new Error(text.changingBattle)
        await autosave!.hold()
        return autosave!
      },
      checkpoint: saveLiveProgress,
      reload() {
        wizardDirty = false
        location.reload()
      },
    })
})
const journalDialog = document.querySelector<HTMLDialogElement>('#journal')!
const training = document.querySelector<HTMLElement>('#training')!
const picker = document.querySelector<HTMLDialogElement>('#army-picker')!
const handbook = document.querySelector<HTMLDialogElement>('#handbook')!
const handbookStatus = document.querySelector<HTMLElement>('#handbook-status')!
const handbookEntry = document.querySelector<HTMLElement>('#handbook-entry')!
const hint = document.querySelector<HTMLElement>('#hint')!
document.querySelector('#demo')!.insertAdjacentHTML('beforeend', wizardActions.eraser.icon)
const action = document.querySelector<HTMLElement>('#action')!
const objective = document.querySelector('#objective')!
const lessonProgress = document.createElement('span')
const lessonCount = document.createElement('span')
const lessonBar = document.createElement('progress')
lessonBar.setAttribute('aria-labelledby', 'action')
const approaches = new Map<number, Level>()
let queuedStroke: GameCommand[] | undefined
function discardQueuedStroke() {
  if (queuedStroke) for (const cmd of queuedStroke) if (cmd.type === 'brush-result') simulation.send(cmd)
  if (queuedStroke) queuedStroke.length = 0
}

function send(cmd: SimulationCommand) {
  if (queuedStroke) {
    if (cmd.type === 'load' || cmd.type === 'restart' || cmd.type === 'pause') {
      discardQueuedStroke()
      queuedStroke = undefined
      if (selected !== undefined) simulation.send({ type: 'select', tool: selected })
    } else if (cmd.type === 'brush-result' || cmd.type === 'down' || cmd.type === 'move' || cmd.type === 'up' || cmd.type === 'stop' || cmd.type === 'select') {
      queuedStroke.push(cmd)
      return
    }
  }
  simulation.send(cmd)
}

let army: ReturnType<typeof armyFor>
let selected: Tool | undefined
let lineDrawn = false
let drawnTroops = 0
let erasedTroops = live?.erased ?? 0
let eraserReady = false

let debugTravel = false
function lessonControls() {
  const next = onboardingControls(pending, owned.size, upgradePoints, rewards, eraserReady)
  return debugTravel ? { ...next, confined: false, zoomLimited: false, attack: true, zoom: true, pan: true } : next
}

let controls = lessonControls()

function clearAim() {
  aim = undefined
  hotbar.aim(undefined)
}

function selectKingdom(spell: KingdomCast, initial?: number) {
  if (!plannedWorld || !battleUi || !map || !current || !army.abilities.has(spell)) {
    notices.add(text.waitMap)
    return false
  }
  aim?.close()
  stop()
  const commit = (id?: number) => void kingdomControls.confirm(spell, id).catch(report)
  if (spell === 'divineConquest') commit()
  else {
    aim = battleUi.aimKingdom({
      spell, initial, owned, world: plannedWorld, map, controls: kingdomControls, commit, report,
      dismiss: clearAim,
    })
    hotbar.aim(spell)
  }
  return true
}

const hotbar = bindHotbar(progress.hotbar, () => saveProgress(checkpointSite), tool => {
  aim?.close()
  selected = tool
  setTool(tool)
  showLesson()
  refresh()
}, () => stop(), tool => openHandbook(isKingdomCast(tool) ? { kind: 'kingdom', ability: tool }
  : isSpell(tool) ? { kind: 'spell', spell: tool } : { kind: 'tool', tool }), spell => {
  aim?.close()
  syncBattlePause()
  if (worldPaused() || picker.open || pendingCatastrophe) return false
  if (isKingdomCast(spell)) return selectKingdom(spell)
  if (spell === 'recallAll') {
    resumeForCommand()
    wand.cast(wizard, performance.now())
    field?.cancel()
    if (queuedStroke) {
      // Keep terrain preparation running, but discard samples drawn before the recall.
      discardQueuedStroke()
      if (selected !== undefined) simulation.send({ type: 'select', tool: selected })
    }
    autosave?.changed()
    map?.strays.recallAll()
    send({ type: 'recallAll' })
    audio.player?.action('recall')
    restartHeldStroke()
    return true
  }
  const atlas = map
  if (spell === 'moveWizard') {
    if (!atlas || campaign.hidden) {
      notices.add(text.waitMap)
      return false
    }
    aim = atlas.wizard.aimMove(clearAim)
    hotbar.aim(spell)
    return true
  }
  if (!atlas || campaign.hidden || !battleUi || !current) {
    countAction('spell:loading', 1)
    notices.add(text.waitMap)
    return false
  }
  const ui = battleUi
  const legendary = ui.isLegendary(spell)
  if (!controls.attack || legendary && controls.zoomLimited) {
    countAction('spell:locked', 1)
    notices.add(text.learnMap)
    return false
  }
  stop()
  aim = ui.aimSpell({
    spell, army, report, wizard: () => wizard, presence: () => presence, view: () => atlas.spellView, focus: atlas.focusSpell, terrain: atlas.impactTerrain,
    dismiss(cast) {
      clearAim()
      if (!cast && controls.step === 'castFireball') showLesson()
    },
    commit(target, end, impacts) {
      if (worldPaused() || picker.open || pendingCatastrophe || !current || !army.spells.has(spell)) return false
      if (ui.spellStatus(spell, current, army).seconds) {
        countAction('spell:cooldown', 1)
        return false
      }
      resumeForCommand()
      if (legendary) void castLegendary(impacts).catch(report)
      else {
        const session = sessionId
        const apply = (ready: boolean) => {
          if (!ready || workerPaused || session !== sessionId || worldPaused()) return
          wand.cast(target, performance.now())
          send({ type: 'cast', spell, target, end })
          autosave?.changed()
        }
        if (field) void field.prepareCast(target, end, spell).then(apply).catch(report)
        else apply(true)
      }
      return true
    },
  })
  hotbar.aim(spell)
  if (spell === 'fireball') {
    spellLesson('selectFireball')
    if (controls.step === 'castFireball') showLesson()
  }
  return true
}, command => control(command, 'hotbar'), () => ({ conversionReady, conquestRace }))

// A quick selection or cast can arrive while the previous checkmark is still animating.
function spellLesson(key: 'selectFireball' | 'castFireball') {
  if (!pending[key] || lessonControls().step !== key) return
  finishStep(key)
  saveProgress(checkpointSite)
}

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
// A restored checkpoint may be off screen or paused at settlement-icon scale.
let drawingScale = storage?.firstVisit ?? true
if (!drawingScale) actors.style.visibility = groundCanvas.style.visibility = 'hidden'
let nearby: Location | undefined = site
let changing = 0
let idleSince: number | undefined
let screenView: View
const earlyWheels: WheelEvent[] = []

let transition: { elapsed: number, last: number } | undefined

function guideHome() {
  map?.home.toggleAttribute('data-guide', !transition && controls.step === 'home')
}

function finishStep(key: Lesson) {
  if (pending[key]) track('lesson_completed', { lesson: key })
  pending = { ...pending, [key]: false }
  refreshDebug?.()
  if (controls.step !== key || transition || journalDialog.open) return updateOnboarding()
  const { attack } = lessonControls()
  if (controls.attack !== attack) {
    stop()
    applyControls({ ...controls, attack })
  }
  transition = { elapsed: 0, last: 0 }
  clearLessonGuides()
  guideHome()
}

function clearLessonGuides() {
  hotbar.guide(undefined)
  journal?.showStep(undefined)
}

function advanceLesson(time: number) {
  if (!transition) return
  const active = !worldPaused() && !picker.open
  const previous = lessonPhase(transition.elapsed)
  if (active && !transition.last && previous === 'complete') hint.classList.add('checked')
  if (active && transition.last) transition.elapsed += Math.min(64, time - transition.last)
  transition.last = active ? time : 0
  const phase = lessonPhase(transition.elapsed)
  if (phase === previous) return
  if (phase === 'exit') hint.classList.add('exiting')
  if (phase === 'reveal') {
    showLesson()
    hint.classList.remove('exiting', 'checked')
  }
  if (phase === 'active') {
    transition = undefined
    updateOnboarding()
  }
}

function applyControls(next: typeof controls) {
  const changed = next.moveWizard !== controls.moveWizard
  controls = next
  if (changed && sessionId) {
    syncWizard()
    if (next.moveWizard && drawn) prepareFall()
  }
  map?.setControls(controls)
}

function updateOnboarding() {
  if (transition) return
  if (!pending.erase || pending.draw) eraserReady = false
  const next = lessonControls()
  if (controls.attack !== next.attack) stop()
  applyControls(next)
  journal?.showStep(controls.step)
  guideHome()
  hotbar.allowSkills(!pending.erase || eraserReady, controls.moveWizard)
  if (level) showLesson()
  startRaid()
}

const raidAssets = lazy(text.raidResource, async () => {
  const [peasants, ui] = await Promise.all([loadUnits('humans', true), laterBattleUi(), simulation.prepareDefenses()])
  battleUi = ui
  while (requested || !scene.prepareUnits(peasants)) await new Promise(requestAnimationFrame)
  scene.setUnits(peasants)
})
let raidReady = false
let raidSent = false

function startRaid() {
  if (raidSent || workerPaused || pending.draw || pending.erase || transition || campaign.hidden) return
  if (field?.connected) {
    if (!field.frame(current, 0)?.awaitingRaid) return
  } else if (!raidReady || !current?.awaitingRaid) return
  if (!field?.connected && !approaches.has(site.id)) {
    if (!queuedStroke) extendBattle()
    return
  }
  raidSent = true
  send({ type: 'raid', view: map!.relative(kingdom.capital) })
}

function prepareRaid() {
  hideFailedLoad()
  void raidAssets().then(() => {
    raidReady = true
    startRaid()
  }).catch(reason => report(reason, prepareRaid))
}

function countErased(count: number) {
  if (count > 0) audio.player?.action('recall')
  if (transition || !eraserReady || !count) return
  erasedTroops += count
  if (erasedTroops < eraseGoal) return showLesson()
  erasedTroops = eraseGoal
  showLesson()
  completeLesson('erase')
}

function checkLessons(frame: GameSnapshot) {
  if (!drawingScale || transition || queuedStroke || simulationPaused() || nearby?.id !== site.id) return
  const strays = map?.strays.troops ?? []
  const count = frame.count + strays.reduce((n, troop) => n + Number(troop.erased === undefined), 0)
  if (pending.draw) {
    if (count !== drawnTroops) {
      drawnTroops = count
      showLesson()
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
  setOnboardings({ ...pending, [key]: enabled })
}

function setOnboardings(next: Onboardings) {
  transition = undefined
  hint.classList.remove('exiting', 'checked')
  if (next.erase !== pending.erase) erasedTroops = 0
  if (next.draw !== pending.draw) lineDrawn = false
  for (const lesson of lessons) {
    if (pending[lesson] && !next[lesson]) track('lesson_skipped', { lesson })
  }
  pending = next
  updateOnboarding()
  refreshDebug?.()
  saveProgress(checkpointSite)
}

function completeLesson(key: Lesson) {
  if (transition || controls.step !== key) return
  finishStep(key)
  saveProgress(checkpointSite)
}

function local(point: Point) {
  return Math.abs(point.x) <= level.width / 2 + pursuitRadius && Math.abs(point.y) <= level.height / 2 + pursuitRadius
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
    if (!campaign.hidden) resizePending = true
    startRaid()
    map?.refresh()
    refresh()
  }).catch(reason => {
    if (queuedStroke === queue) {
      discardQueuedStroke()
      queuedStroke = undefined
    }
    report(reason, current?.awaitingRaid ? prepareRaid : undefined)
  })
}

function footprint(): number {
  return selected === undefined || selected === 'eraser' ? radius : armyUnitFor(selected).body.radius
}

function preview(point: Point): BrushPreview {
  const world = { x: point.x + site.x, y: point.y + site.y }
  if (!inWizardRange(wizard, world, army.abilities) && !presence?.covers(world.x, world.y)) return text.outOfRange
  if (field?.connected) {
    const near = field.nearest(world)
    const district = near && field.districts.get(near.id)
    if (near && !district) return { action: '', district: near.id }
    if (district) {
      const id = district.site.id
      const hint = previewAt({ x: world.x - district.site.x, y: world.y - district.site.y },
        district.level, district.ground, field.frame(current, id))
      if (id === current?.district) return hint
      return typeof hint === 'string' ? { action: hint, district: id } : { ...hint, district: id }
    }
  }
  if (selected !== 'eraser' && map?.strays.blockedByIce(world, footprint())) return text.iceWall
  return previewAt(point, level, approaches.get(site.id) ?? level, current)
}

function previewAt({ x, y }: Point, level: Level, field: Level, current: GameSnapshot | undefined): BrushPreview {
  if (selected === 'eraser') return ''
  const size = footprint()
  const blocked = obstruction(field, x, y, size)
  if (blocked === 'edge' && field === level) return ''
  if (blocked) return text.groundHint(blocked)
  return battleUi?.previewDefenses(level, current, x, y, size) ?? ''
}

function away() {
  return pageAway || document.hidden || !document.hasFocus()
}

function gamePaused() {
  return !sessionId || wizardHp === 0 || away()
    || feedbackOpen || welcoming || victory || phoneNotice.open || menu.open || confirmation.open
    || journalDialog.open || handbook.open || townPrompt
}

function worldPaused() {
  return !!changing || gamePaused()
}

function brushUnavailable() {
  return !drawingScale || worldPaused()
}

function simulationPaused() {
  return resumeRequired || worldPaused() || picker.open
}

function resumeForCommand() {
  if (!resumeRequired || worldPaused() || picker.open) return
  resumeRequired = false
  syncBattlePause()
}

function togglePause() {
  if (worldPaused() || picker.open) return
  if (!resumeRequired) return pauseGame()
  resumeRequired = false
  aim?.cancelPress()
  syncBattlePause()
}

function pauseBattle(request: number | undefined, troop?: number, district?: number) {
  if (!workerPaused) {
    workerPaused = true
    if (current) metrics?.playing(false, away() ? 'background' : !wizardHp ? 'defeat' : victory ? 'victory' : welcoming ? 'welcome'
      : feedbackOpen || menu.open || journalDialog.open || picker.open || handbook.open || townPrompt ? 'menu'
      : resumeRequired ? 'manual' : changing ? 'transition' : 'other')
    field?.cancel()
    stop()
  }
  send({ type: 'pause', request, troop, district })
}

function syncBattlePause() {
  if (workerPaused === undefined) return
  audio.player?.sync()
  const paused = simulationPaused()
  map?.setPaused(paused)
  if (paused === workerPaused) return
  if (paused) pauseBattle(undefined)
  else {
    workerPaused = false
    if (current) metrics?.playing(true)
    send({ type: 'resume' })
    startRaid()
  }
}

function openHandbook(subject: HandbookSubject, district?: number) {
  if (!current || worldPaused()) return
  const battle = sessionId
  const request = ++handbookRequest
  handbookEntry.replaceChildren()
  handbookStatus.textContent = text.loadingEntry
  const answer = new Promise<GameSnapshot>(resolve => { answerHandbook = resolve })
  handbook.showModal()
  track('menu_opened', { menu: 'handbook' })
  audio.player?.sync()
  map?.setPaused(true)
  pauseBattle(request, subject.kind === 'troop' ? subject.id : undefined, district)

  const stillOpen = () => handbook.open && sessionId === battle && handbookRequest === request
  void Promise.all([handbookScreen(), answer]).then(([{ renderHandbook, contextualDamageRows }, snapshot]) => {
    if (!stillOpen()) return
    const local = district === undefined || (!snapshot.neighbors && district === site.id)
      ? snapshot : field?.frame(snapshot, district)
    const arena = district === undefined || district === site.id ? level : field?.districts.get(district)?.level
    if (!local || !arena) {
      handbookStatus.textContent = text.missingEntry
      return
    }
    const frame = local === snapshot ? local : { ...local, inspectedTroop: snapshot.inspectedTroop }
    renderHandbook(handbookEntry, subject, { level: arena, army, snapshot: frame }, contextualDamageRows)
    handbookStatus.textContent = ''
  }, reason => {
    if (!stillOpen()) return
    console.error('Cannot load the handbook entry.', { reason })
    handbookStatus.textContent = text.failedEntry
  })
}

canvas.oncontextmenu = async event => {
  if (!drawingScale || !current || current.background || !drawn || simulationPaused() || (event instanceof PointerEvent && event.pointerType === 'touch')) return
  const { left, top, width, height } = actors.getBoundingClientRect()
  const x = (event.clientX - left) * view.w / width, y = (event.clientY - top) * view.h / height
  const hit = (await mapScreen()).inspectLayers(x, y, scene)
  if (hit) openHandbook(hit.subject, hit.id)
}

let strokeArea: 'battle' | 'country' | 'blocked' | undefined
let measurement: ReturnType<typeof measureBrush> | undefined
function brushCommand(cmd: BrushCommand) {
  if (cmd.type === 'down' && metrics && typeof selected === 'number') measurement ??= measureBrush(metrics)
  routeBrush(cmd)
  if (measurement && (cmd.type === 'up' || cmd.type === 'stop' || cmd.type === 'end')) {
    const reply = measurement.end()
    measurement = undefined
    if (field?.connected) field.afterBrush(reply)
    else send({ type: 'brush-result', reply })
  }
}

function routeBrush(cmd: BrushCommand) {
  if (cmd.type === 'down') resumeForCommand()
  if ((cmd.type === 'up' || cmd.type === 'end') && strokeArea && strokeArea !== 'blocked') autosave?.changed()
  if (cmd.type === 'select') return field?.connected ? field.select(cmd.tool) : send(cmd)
  if (cmd.type === 'stop' || cmd.type === 'end') {
    strokeArea = undefined
    map?.strays.stop()
    if (!field?.connected) send({ type: 'stop' })
    else if (cmd.type === 'end') field.endStroke()
    else field.cancelStroke()
    return
  }
  const world = { x: cmd.x + site.x, y: cmd.y + site.y }
  if (cmd.type === 'down' || cmd.type === 'move') wand.cast(world, performance.now())
  if (!inWizardRange(wizard, world, army.abilities) && !presence?.covers(world.x, world.y)) {
    if (measurement) measurement.result.range = true
    if (strokeArea !== 'blocked') {
      notices.add(text.rangeError)
      routeBrush({ type: 'end' })
    }
    strokeArea = cmd.type === 'up' ? undefined : 'blocked'
    return
  }
  const inside = controls.attack && (field?.connected ? !!field.nearest(world) : local(cmd) && nearby?.id === site.id && !owned.has(site.id))
  if (cmd.type !== 'down' && strokeArea === undefined) return
  const area = inside ? 'battle'
    : controls.attack && selected !== 'eraser' && local(cmd) && brushAction(preview(cmd)) ? 'blocked' : 'country'
  const point = { ...cmd, type: strokeArea !== area && cmd.type === 'move' ? 'down' as const : cmd.type, rows: hotbar.rows }
  if (strokeArea !== area) {
    if (strokeArea !== 'battle') map?.strays.stop()
    else if (field?.connected) field.endStroke()
    else send({ type: 'stop' })
  }
  strokeArea = cmd.type === 'up' ? undefined : area
  if (area === 'blocked') return
  if (inside || selected === 'eraser') {
    if (!field?.connected && point.type === 'down' && inside && selected !== 'eraser') {
      if (checkpointSite?.id !== site.id) checkpoint(site, level)
    }
    if (!field?.connected && inside && selected !== 'eraser' && !queuedStroke && !approaches.has(site.id) &&
      (Math.abs(point.x) + footprint() > level.width / 2 || Math.abs(point.y) + footprint() > level.height / 2)) {
      extendBattle()
    }
    if (field?.connected) field.sample({ ...point, ...world })
    else send(point)
  }
  if (!inside || selected === 'eraser') {
    const erased = map?.strays.sample({ ...point, ...world }, selected, measurement)
    if (erased) {
      metrics?.erase(erased)
      countErased(erased)
    }
  }
}

const { stop, restartHeldStroke, setTool, refresh, moved, holding, hoveredDefense } = bindBrush(canvas,
  () => brushUnavailable() || picker.open || !current,
  () => screenView, preview, footprint, brushCommand, () => { lineDrawn = true })
canvas.addEventListener('wheel', event => {
  if (!campaign.hidden) return
  event.preventDefault()
  if (controls.pan || controls.zoom) earlyWheels.push(event)
}, { passive: false })

let refreshDebug: (() => void) | undefined
function setupDebug(atlas: WorldMap, switchDebugFaction: typeof import('./debug-faction.ts').switchDebugFaction) {
  return atlas.bindDebug({
    owned,
    rewards: () => rewards,
    switchFaction() {
      if (!level || changing) return notices.add(text.waitSwitch)
      equipArmy(switchDebugFaction(rewards, hotbar.bindings))
    },
    points: () => upgradePoints,
    hasOnboardings: () => lessons.some(key => pending[key]),
    skipOnboardings: () => setOnboardings(skippedOnboardings),
    jump: destination => {
      stop()
      if (controls.zoomLimited || !controls.attack) {
        debugTravel = true
        controls = lessonControls()
        atlas.setControls(controls)
      }
      atlas.jump(destination)
    },
    close: () => {
      if (!debugTravel) return
      debugTravel = false
      updateOnboarding()
    },
    restart: destination => {
      if (changing) return notices.add(text.waitRestart)
      void requestBattle(settlementSource(destination), (next, prepared) => {
        if (owned.has(destination.id)) return
        site = destination
        approaches.delete(site.id)
        showBattle(next, prepared, 'restart')
        autosave?.changed()
        if (checkpointSite?.id !== site.id) checkpoint(site, next)
        atlas.refresh()
      }).catch(reason => report(reason))
    },
    win: async destination => {
      if (owned.has(destination.id)) return
      await (await loadKingdom()).rate(destination)
      if (owned.has(destination.id)) return
      send({ type: 'settle', site: destination.id })
      capture(destination)
    },
    adjustPoints: delta => {
      upgradePoints = adjustDebugPoints(upgradePoints, delta)
      saveProgress(checkpointSite)
      showPoints()
      updateOnboarding()
    },
    maxSkills(all) {
      if (!level || changing) return notices.add(text.waitUpgrade)
      if (rewards.length === all.length) return notices.add(text.maxed)
      applyUpgrades(all, upgradePoints, openingMilestones.expeditionAvailable)
    },
  })
}

let warmUp: ReturnType<typeof createWarmUp> | undefined
const background = lazy(text.backgroundResource, async () => {
  const { createWarmUp } = await import('./warm-up.ts')
  return warmUp = createWarmUp({
    currentArt: async () => { await loadPortraits(armyUnit(starterSlot(rewards)).race) },
    laterScreens: [armyPicker, upgradesScreen, handbookScreen],
    victoryMap: worldMap,
    nextBattle: async calm => {
      if (current?.awaitingRaid) await raidAssets()
      const world = await loadKingdom()
      const next = world.frontier(new Map(owned).set(site.id, site)).values().next().value
      if (next) {
        await calm()
        await prepareBattle(await battleAt(next), calm)
      }
    },
    laterArt: () => loadSheet('demons'),
    extras: [async calm => audio.player?.prepare(calm), menuScreen, () => journal!.prepare()],
  }, warnInAdvance)
})

async function loadPortraits(faction: Race): Promise<Portraits> {
  return { race: faction, bitmap: await loadSheet(`${faction}-portraits`), starter: false }
}

async function battleArt(next: Level, equipped: Rewards, calm: Calm) {
  const { id, race: defender, biome } = kingdom.capital
  const openingArena = next === battles.get(id) || (activeBattle?.siteId === id && next === activeBattle.arena)
  const opening = openingArena && equipped.length === 1 ? openingAssets(next, live?.simulation.encounters.get(id)) : undefined
  const starter = opening?.starter ?? false
  const openingScenery = starter && next.race === defender && obstacleRow(next.biome) === obstacleRow(biome)
    && !next.terrain?.cells.includes(ground.mountain)
  const scenery = loadSheet(openingScenery ? 'first' : next.race)
  // The drawing lesson needs only the starter. Prepare raiders after the first frame.
  const openingLesson = starter && !sessionId && !live && !owned.size && pending.draw && isClearing(next)
  const rosters = openingLesson ? [armyUnit(starterSlot(equipped)).race] : armyRaces
  const units = Promise.all(rosters.map(race => loadUnits(race, starter)))
  if (openingScenery) void Promise.all([scenery, units]).then(loadKingdom).catch(warnInAdvance)
  const portraits = starter ? units : Promise.all(rosters.map(loadPortraits))
  const laterUi = !opening || opening.battleUi ? laterBattleUi() : undefined
  const jobs = equipped.some((reward, i) => i > 0 && reward.kind === 'unit') ? recruitJobs() : undefined

  let preparing = true
  const prepareScenery = scenery.then(async sheet => {
    while (preparing) {
      await calm()
      if (!preparing) break
      scene ??= createScene(actors, groundCanvas, () => battleUi!)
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

async function prepareBattle(next: Level, calm: Calm): Promise<void> {
  const art = battleArt(next, rewards, calm)
  try {
    await Promise.all([art, needsDefenses(next) && startSimulation().prepareDefenses()])
  } catch (reason) {
    // This pass has one calm-frame continuation. Finish pending art before the next step can use it.
    await Promise.allSettled([art])
    throw reason
  }
}

let resizePending = false
let showingCountry = false
let sized: Level | undefined
function sizeField() {
  const { cx, cy } = groundCenter(level)
  const frame = drawingScale && map && !campaign.hidden && (field?.connected || approaches.has(site.id) || showingCountry) ? map.battleWindow(site) : { cx, cy, w: 2 * cx, h: 2 * cy }
  if (drawn && level === sized && frame.cx === view.cx && frame.cy === view.cy && frame.w === view.w && frame.h === view.h && !campaign.hidden) return
  sized = level
  view = frame
  scene.resize(view, level)
  map?.projectBattle(site, view, { cx, cy })
}

function showLesson() {
  if (transition && lessonPhase(transition.elapsed) !== 'reveal') return
  const step = (transition ? lessonControls() : controls).step
  hint.hidden = !step
  if (!step) {
    metrics?.showLesson(undefined)
    delete hint.dataset.demo
    clearLessonGuides()
    return
  }
  const drawing = step === 'draw' && typeof selected === 'number'
  const raid = step === 'capture' && isClearing(level) && !owned.has(site.id) && !pending.draw && !pending.erase && drawingScale
  const guideBack = raid && typeof selected !== 'number'
  const tip: Hint | undefined = raid ? { action: text.defeatPeasants,
    detail: guideBack ? text.chooseReinforcements : text.drawReinforcements }
    : step === 'capture' && pending.erase && !owned.size ? { demo: 'draw', action: text.drawForRecall, detail: text.dragAcrossGround }
    : step === 'draw' || step === 'erase' || step === 'capture'
      ? openingHint(step, drawingScale, drawing, selected === 'eraser', drawnTroops, erasedTroops)
      : map?.mapHint(step, upgradePoints, aim?.spell === 'fireball', drawingScale)
  if (!tip) {
    // A resumed map lesson becomes available with the map controls.
    hint.hidden = true
    return
  }
  metrics?.showLesson(step)
  hotbar.guide(transition ? undefined : guideBack ? army.roster[0]
    : step === 'erase' && selected !== 'eraser' ? 'eraser' : tip.demo === 'selectFireball' ? 'fireball' : undefined)
  hint.dataset.demo = tip.demo ?? step
  if (step === 'zoom') map?.showZoomProgress()
  action.textContent = tip.action
  objective.textContent = tip.detail
  if (tip.progress) {
    const { value, goal } = tip.progress
    lessonCount.textContent = String(value)
    lessonBar.max = goal
    lessonBar.value = value
    lessonProgress.replaceChildren('· ', lessonCount, `/${goal} `, lessonBar)
    objective.append(' ', lessonProgress)
  }
}

type PreparedBattle = Readonly<{
  art: Awaited<ReturnType<typeof battleArt>>
  army: ReturnType<typeof armyFor>
  input: BattleInput
}>

async function requestBattle(source: (signal: AbortSignal) => Level | Promise<Level>,
  commit: (next: Level, battle: PreparedBattle) => void, equipped?: Rewards): Promise<boolean> {
  hideFailedLoad()
  const request = beginRequest()
  const { signal } = request
  const cancelled = new Promise<undefined>(resolve => signal.addEventListener('abort', () => resolve(undefined), { once: true }))
  try {
    const next = await Promise.race([cancelled, source(signal)])
    if (!next || signal.aborted) return false
    const worker = startSimulation()
    const loadout = equipped ?? rewards
    const currentArmy = armyFor(loadout, towns)
    const input = resolveBattleInput({ ...next, ...currentArmy }, currentArmy.roster)
    const art = battleArt(next, loadout, async () => {
      await new Promise(requestAnimationFrame)
      signal.throwIfAborted()
    })
    const prepared = needsDefenses(input) || (live || towns.length) && !sessionId
      ? Promise.all([art, worker.prepareDefenses(), (live?.country.length || existingKingdom || progress.questCounts) && mapScreen()]).then(([art]) => art) : art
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

const settlementSource = (destination: Location) => (signal: AbortSignal) =>
  battleAt(destination, () => signal.throwIfAborted())

async function restoreBattle(destination: Location, arena: Level | undefined) {
  try {
    const source = settlementSource(destination)
    await requestBattle(async signal => {
      if (!arena) arena = await source(signal)
      else if (!destination.difficulty) await (await loadKingdom()).rate(destination)
      if (arena.version >= 16 && arena.version <= worldVersion && arena.terrain && !arena.terrain.world) {
        const planned = await source(signal)
        signal.throwIfAborted()
        const terrain = planned.terrain!
        const restored = { ...arena, terrain: terrain.world?.checkpoint ? terrain : { ...arena.terrain, world: terrain.world } }
        if (activeBattle?.arena === arena) activeBattle = { ...activeBattle, arena: restored, recorded: arena }
        arena = restored
      }
      const saved = live?.simulation.encounters.get(destination.id)
      if (saved && saved.width > arena.width && (!owned.has(destination.id) || destination.town)) {
        const field = await (await loadKingdom()).approach(destination, arena)
        approaches.set(destination.id, { ...arena, ...field })
      }
      return arena
    }, (next, prepared) => {
      if (storage?.arena) restoredLayouts.set(site.id, next)
      if (live) {
        simulation.send({ type: 'restore', state: live.simulation, scars, captured: live.simulation.sites.filter(id => owned.has(id) && !owned.get(id)?.town) })
        live.simulation.encounters.clear()
      }
      showBattle(next, prepared, 'load')
      if (!storage?.arena && !owned.has(site.id)) checkpoint(site, level)
    })
  } catch (reason) {
    if (!(reason instanceof LoadError)) throw reason
    report(new LoadError(text.restoreFailed, { cause: reason }), () => void restoreBattle(destination, arena))
  }
}

function showBattle(next: Level, { art: { scenery, units, portraits, ui, descriptions }, army: currentArmy, input }: PreparedBattle, type: 'load' | 'restart') {
  field?.disconnect()
  const starter = currentArmy.roster[0]
  scene.setSheet(scenery)
  for (const page of units) scene.setUnits(page)
  stop()
  map?.strays.equip(starter, currentArmy.abilities, currentArmy.upgrades, currentArmy.bonuses)
  if (army?.roster[0] !== starter) {
    const { race, slot } = armyUnit(starter)
    const sheet = portraits.find(page => page.race === race)!
    document.querySelector('#soldiers')!.replaceChildren(...Array.from({ length: demoTroops }, (_, i) => {
      const soldier = portrait(sheet, slot)
      soldier.style.animationDelay = i / 4 + 's'
      return soldier
    }))
  }
  army = currentArmy
  level = next
  if (!campaign.hidden && !owned.has(site.id) && !approaches.has(site.id)) {
    const destination = site
    void loadKingdom().then(world => world.approach(destination, next)).catch(warnInAdvance)
  }
  battleUi = ui ?? battleUi
  drawn = false
  audio.player?.sync()
  canvas.inert = true
  if (campaign.hidden) {
    screenView = view = levelViewport(innerWidth, innerHeight, level)
    scene.resize(view, level)
  } else {
    sizeField()
    screenView = map!.relative(site)
  }
  lineDrawn = !sessionId && !!live?.simulation.army
  drawnTroops = 0
  if (eraserReady) {
    eraserReady = false
    updateOnboarding()
  }
  sessionId++
  workerPaused = simulationPaused()
  if (sessionId === 1 && presence?.active) send({ type: 'presence', field: presence.field })
  syncWizard(sessionId === 1 ? wizardHp : undefined, army.abilities)
  const approach = sessionId === 1 ? approaches.get(site.id) : undefined
  const parcel = owned.has(site.id) ? undefined : plannedWorld?.guardianParcel(site)
  send({ type, sessionId, sounds: audio.enabled, origin: { x: site.x, y: site.y }, level: { ...input, guardianTerritory: parcel?.edges, roaming: true }, paused: workerPaused,
    field: approach && { width: approach.width, height: approach.height, terrain: approach.terrain },
    site: site.id, captured: owned.has(site.id) && !input.town })
  if (parcel && map?.strays.occupies(site, parcel)) send({ type: 'guardian-occupancy', sites: [site.id] })
  if (previous) simulation.recycle(previous)
  if (current) simulation.recycle(current)
  previous = current = undefined
  raidSent = false
  hotbar.show(army, site.id, portraits, descriptions?.unitJob, ui)
}

function showPoints() {
  journal?.showPoints(upgradePoints, upgradeGoal, rewards)
  refreshDebug?.()
}

let requestedPersistence = false
let latestSave = 0
function saveProgress(battle: Location | null, snapshot?: LiveBattle) {
  if (!storage || fall.open || defeat.open) return
  if (needsSnapshot && !snapshot && wizardHp) return
  wizardDirty = false
  const saving = ++latestSave
  showSaveError('', undefined)
  saveIndicator.start()
  const coordinates = ({ col, row }: Location) => ({ col, row })
  const checkpoint = battle && activeBattle?.siteId === battle.id ? activeBattle : undefined
  const arena = checkpoint?.recorded ?? checkpoint?.arena
  const questCounts = questLog?.counts ?? progress.questCounts
  const saved = storage.save({
    mode: progress.mode, seed: kingdom.seed, layout, wizard, wizardHp, phoenixUsed, points: upgradePoints, rewards,
    playerColor, openingMilestone, trackedQuest, upgradeGoal, questCounts, hotbar: hotbar.bindings, ...saveOnboardings(pending),
    owned: Array.from(owned.values(), coordinates), lastVictory: lastVictory && coordinates(lastVictory),
    battle: battle && coordinates(battle), scars, towns, conversionReady, conquestRace,
  }, arena, snapshot).then(() => {
    savedCounts = questCounts
    if (snapshot) needsSnapshot = false
    if (saving === latestSave) saveIndicator.finish()
    return true
  }, error => {
    console.error('Cannot save campaign progress.', { error })
    if (error instanceof CampaignConflict) autosave?.stop()
    if (saving !== latestSave) return false
    saveIndicator.fail()
    showSaveError(error instanceof CampaignConflict
      ? text.campaignConflict
      : error instanceof UnsupportedCampaignSave ? error.message
        : text.campaignSaveError, error)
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

async function saveLiveProgress() {
  const snapshot = await simulation.saveSimulation()
  if (snapshot.wizardLife?.hp === 0) return false
  const saved = await saveProgress(checkpointSite, { simulation: snapshot, country: map!.strays.save(), erased: erasedTroops })
  if (!saved) send({ type: 'invalidate-save' })
  return saved
}

function checkpoint(destination: Location, arena: Level) {
  checkpointSite = destination
  if (activeBattle?.arena !== arena) activeBattle = { siteId: destination.id, arena }
  saveProgress(destination)
}

function moveCamera(near: Location | undefined, active: boolean, sites: Location[]) {
  refreshDebug?.()
  screenView = map!.relative(site)
  if (!wizardHp) {
    drawingScale = true
    resizePending = true
    return
  }
  if (controls.step === 'zoom' && !transition) map!.showZoomProgress()
  if (field && !changing && !queuedStroke && (field.connected || !controls.confined && controls.attack)) {
    field.move(active && controls.attack ? sites : [], sessionId, army, wizard)
    if (!battleUi) void laterBattleUi().then(ui => { battleUi = ui }, warnInAdvance)
  }
  if (showingCountry || (field?.connected || approaches.has(site.id)) && map!.visible) resizePending = true
  const scaleChanged = drawingScale !== active
  const leaving = drawingScale && !active
  drawingScale = active
  audio.player?.move()
  aim?.paint?.()
  nearby = near
  if (scaleChanged && controls.step) showLesson()
  if (active && (field?.connected || near?.id === site.id)) idleSince = undefined
  else idleSince ??= performance.now()
  if (leaving) {
    idleSince = performance.now()
    stop()
    for (const id of approaches.keys()) if (owned.has(id)) approaches.delete(id)
    if (owned.has(site.id)) resizePending = true
  }
  syncBattlePause()
  moved()
}

// The last pre-pause frames can change both the purchase balance and the focused arena.
function pauseForArmy() {
  changing++
  syncBattlePause()
  field?.suspend()
  return simulation.drain()
}

function finishArmyChange() {
  changing--
  if (!changing && wizardHp && (sacrifice || foundations.length)) resolveKingdom()
  syncBattlePause()
  map?.refresh()
}

function equipArmy(swap?: ReturnType<typeof import('./debug-faction.ts').switchDebugFaction>) {
  void requestBattle(async () => {
    await pauseForArmy()
    if (swap) await Promise.all([autosave?.hold(), simulation.prepareDefenses()])
    return level
  }, (next, battle) => {
    // A Debug swap changes the IDs of live troops. Commit both sides in one checkpoint.
    if (swap) {
      needsSnapshot = !!storage
      setRewards(swap.rewards)
      conquestRace = undefined
      hotbar.bindings = swap.hotbar
      showPoints()
    }
    const newCeiling = battle.army.abilities.has('metropolis') && !army.abilities.has('metropolis')
    refreshPresence(battle.army)
    showBattle(next, battle, 'load')
    if (newCeiling) map?.refreshMarkers()
  }, swap?.rewards).then(async loaded => {
    if (loaded && swap && storage) await saveLiveProgress()
  }).catch(reason => report(reason, reason instanceof LoadError ? () => equipArmy(swap) : undefined))
    .finally(() => {
      if (swap) autosave?.release()
      finishArmyChange()
    })
}

function setRewards(purchased: Rewards) {
  rewards = purchased
  if (upgradeGoal) {
    const key = rewardKey(upgradeGoal)
    if (purchased.some(reward => rewardKey(reward) === key)) upgradeGoal = undefined
  }
}

function applyUpgrades(purchased: Rewards, balance: number, milestone: typeof openingMilestone) {
  setRewards(purchased)
  openingMilestone = owned.size >= bonusCapture ? openingMilestones.expeditionAvailable : milestone
  upgradePoints = balance
  training.classList.remove('teaching')
  if (pending.upgrade && purchased.some(r => r.kind === 'spell' && r.id === 'fireball')) {
    finishStep('upgrade')
    if (controls.step !== 'closeUpgrades' && pending.closeUpgrades) finishStep('closeUpgrades')
  }
  showPoints()
  saveProgress(checkpointSite)
  equipArmy()
}

function pinUpgrade(next: Reward | undefined) {
  upgradeGoal = next
  showPoints()
  saveProgress(checkpointSite)
}

async function prepareTree(focus?: Reward) {
  const [{ showTree, portraits }, starter] = await Promise.all([upgradesScreen(), loadSheet(`${armyUnit(starterSlot(rewards)).race}-start`)])
  return () => {
    training.classList.toggle('teaching', pending.upgrade && upgradePoints > 0)
    showTree(rewards, upgradePoints, openingMilestone, portraits, starter, notices.add, applyUpgrades, () => controls.step === 'closeUpgrades',
      { current: upgradeGoal, pin: pinUpgrade, focus }, towns)
  }
}

let celebrateCapture = false
function claim(site: Location) {
  celebrateCapture = true
  const points = victoryPoints(site, owned, towns)
  owned.set(site.id, site)
  if (conquestRace && army.abilities.has('divineConquest') && !plannedWorld?.scarred(site)) {
    foundations.push({ site, race: conquestRace })
  }
  upgradePoints += points
  track('settlement_attempt_ended', { site: site.id, outcome: 'victory' })
  track('settlement_captured', { site: site.id, kind: site.kind, difficulty: site.difficulty, points, balance: upgradePoints })
  eraserReady = false
  finishStep('capture')
  if (site.id === westernVillageId && pending.starQuest) {
    pending = { ...pending, starQuest: false, closeJournal: pending.closeJournal && pending.openJournal }
    updateOnboarding()
  }
  if (owned.size === bonusCapture && openingMilestone === openingMilestones.started) {
    openingMilestone = openingMilestones.expeditionAvailable
  }
  lastVictory = site
  if (checkpointSite?.id === site.id) {
    activeBattle = undefined
    checkpointSite = null
  }
  return points
}

function claimAll(sites: readonly Location[]) {
  let total = 0
  let final = false
  for (const target of sites) {
    if (progress.mode === 'campaign' && plannedWorld?.isLastEnemy(owned, target.id)) final = true
    total += claim(target)
  }
  questLog?.refresh(trackedQuest)
  if (final) {
    victory = true
    track('campaign_completed', { settlements: owned.size })
    syncBattlePause()
  }
  return total
}

function capture(site: Location) {
  if (owned.has(site.id)) return
  const points = claimAll([site])
  if (foundations.length) resolveKingdom()
  else saveProgress(checkpointSite)
  autosave?.changed()
  showPoints()
  map?.capture(site)
  notices.add(text.capture(site.name, points))
}

function refreshPresence(equipped: typeof army) {
  if (!plannedWorld || !equipped) return
  const previous = presence
  presence = plannedWorld.townPresence(towns, equipped.abilities)
  map?.strays.setPresence(presence)
  if (presence.active || previous?.active) send({ type: 'presence', field: presence.active ? presence.field : undefined })
}

function updateTowns(next: readonly Town[]) {
  towns = next
  const equipped = armyFor(rewards, towns)
  map!.strays.equip(equipped.roster[0], equipped.abilities, equipped.upgrades, equipped.bonuses)
  refreshPresence(equipped)
  return equipped
}

async function rebuildTown(town: Town, next: Level, landing?: Point) {
  needsSnapshot = !!storage
  townRevision++
  const target = field!.byId.get(town.id)!
  owned.set(town.id, target)
  for (const id of plannedWorld!.affectedByTown(town.id)) {
    battles.delete(id)
    approaches.delete(id)
  }
  restoredLayouts.delete(town.id)
  battles.set(town.id, next)
  const nextTowns = towns.filter(t => t.id !== town.id)
  if (town.level) nextTowns.push(town)
  const equipped = updateTowns(nextTowns)
  await field!.rebuild(target, next, equipped, landing)
  await simulation.drain()
  if (site.id === target.id) site = target
}

async function reloadTownBattle() {
  await requestBattle(settlementSource(site), (arena, prepared) => showBattle(arena, prepared, 'load'))
}

// A final worker frame can contain several captures and a lethal hit together.
function resolveKingdom() {
  needsSnapshot = !!storage
  if (changing) return
  void Promise.all([pauseForArmy(), autosave?.hold()]).then(applyKingdomEvents).catch(report)
}

const kingdomEvents = lazy(text.campaignResource, () => import('./kingdom-events.ts'))

async function applyKingdomEvents() {
  // Keep the worker and autosave paused until the whole batch is ready.
  hideFailedLoad()
  const ready = await Promise.all([
    worldMap(), kingdomEvents(), simulation.prepareDefenses(), laterBattleUi(),
    ...[...new Set(foundations.map(item => item.race))].map(race => loadSheet(race)),
  ]).catch(reason => {
    report(reason, () => void applyKingdomEvents().catch(report))
  })
  if (!ready) return
  const [atlas, { resolveKingdomEvents }] = ready
  try {
    if (!wizardHp) return
    await resolveKingdomEvents(sacrifice, foundations.splice(0), {
      world: plannedWorld!, map: atlas, army, balance: upgradePoints, notice: notices.add, rebuild: rebuildTown,
    })
    await reloadTownBattle()
    if (storage) await saveLiveProgress()
  } finally {
    sacrifice = undefined
    autosave?.release()
    finishArmyChange()
  }
}

async function castLegendary(impacts: readonly import('./generation/scars.ts').Scar[]) {
  const { spell } = impacts[0]
  pendingCatastrophe = true
  try {
    const [world, atlas, { resolveCatastrophe }, disasters, disasterDetail] = await Promise.all([
      loadKingdom(), worldMap(), import('./world-catastrophe.ts'), loadSheet('disasters'), loadSheet('disaster-detail'),
      pauseForArmy(), simulation.prepareDefenses(),
    ])
    if (!wizardHp) return
    await autosave?.hold()
    const { sites, affected } = await resolveCatastrophe(impacts, {
      site, level, project: view => { disasterView = view },
      world, atlas, field: field!, simulation, army, stats, disasters, disasterDetail, sound: audio.player?.catastrophe, frame: () => current!,
    })
    track('spell_cast', { spell })
    if (spell === 'armageddon') track('armageddon_cast', { impacts: impacts.length === 3 ? 3 : 1 })
    metrics?.flush()
    needsSnapshot = !!storage
    scars = world.scars.slice()
    for (const id of affected) {
      battles.delete(id)
      approaches.delete(id)
      restoredLayouts.delete(id)
    }
    const captured = sites.filter(site => !owned.has(site.id))
    const points = claimAll(captured)
    const remaining = towns.filter(town => !world.scarred(town))
    const townLost = remaining.length !== towns.length
    if (townLost) {
      updateTowns(remaining)
      if (!captured.length) atlas.refreshMarkers()
      syncWizard()
    }
    atlas.captureRegion(captured)
    if (captured.length) {
      showPoints()
      const title = captured.length === 1 ? captured[0].name : text.settlements(captured.length)
      notices.add(text.capture(title, points))
    }
    if (storage && !foundations.length) await saveLiveProgress()
    if (townLost || world.scarred(site)) {
      await requestBattle(() => world.scarred(site) ? emptyDistrict(site) : level,
        (next, prepared) => showBattle(next, prepared, 'load'))
    }
  } finally {
    pendingCatastrophe = false
    autosave?.release()
    finishArmyChange()
  }
  audio.player?.move()
}

function changeStar(next: typeof trackedQuest) {
  const quest = next ?? trackedQuest
  if (!quest || trackedQuest === next) return
  trackedQuest = next
  journal!.showQuest(next)
  track('quest_tracking_changed', { quest, starred: !!next })
  if (next && pending.starQuest) finishStep('starQuest')
  saveProgress(checkpointSite)
}

function showVictory() {
  hideFailedLoad()
  void menuScreen().then(view => {
    if (!wizardHp) return
    view.showVictory(stats, owned.size, () => {
      victory = false
      resumeView()
    })
  }, reason => report(reason, showVictory))
}

function openMenu() {
  if (townPrompt) return
  menuStatus.textContent = gameMenu ? '' : text.loadingMenu
  if (!menu.open) {
    menu.showModal()
    track('menu_opened', { menu: 'settings' })
  }
  menuBody.scrollTop = 0
  syncBattlePause()
  void menuScreen().then(view => {
    if (!menu.open) return
    view.show(!!level)
    menuStatus.textContent = ''
  }, reason => {
    if (menu.open) menuStatus.textContent = reason.message
  })
}

gear.onclick = openMenu
if (menu.open) {
  track('menu_opened', { menu: 'settings' })
  openMenu()
}
handbook.querySelector<HTMLButtonElement>('#close-handbook')!.onclick = () => handbook.close()
handbook.onclose = () => {
  if (!handbook.open) answerHandbook = undefined
  resumeView()
}
function resumeView() {
  syncBattlePause()
  if (!worldPaused() && !picker.open) map?.refresh()
}
menu.onclose = confirmation.onclose = picker.onclose = resumeView

function isPhone(userAgent: string): boolean {
  return !/iPad|Tablet/i.test(userAgent) && /iPhone|iPod|Android.*\bMobile\b/i.test(userAgent)
}
if (storage?.firstVisit && isPhone(navigator.userAgent)) {
  phoneNotice.onclose = resumeView
  phoneNotice.showModal()
}

const actions = gear.parentElement!
const advanced = document.querySelector<HTMLDialogElement>('#advanced')!
function placeOverlays() {
  const panel = [handbook, picker, journalDialog].find(dialog => dialog.open)
  const host = panel ?? actions
  if (panel === journalDialog) gear.remove()
  else if (gear.parentElement !== host) host.append(gear)
  const top = [confirmation, advanced, menu].find(dialog => dialog.open) ?? panel ?? document.body
  if (notification.parentElement !== top) top.append(notification)
  if (quill.parentElement !== top) top.append(quill)
}
const overlays = new MutationObserver(placeOverlays)
for (const dialog of document.querySelectorAll('dialog')) overlays.observe(dialog, { attributeFilter: ['open'] })
placeOverlays()
// Native light dismissal can close the handbook on the right-button release that opened it.
bindBackdropDismiss(handbook)
if (!('closedBy' in HTMLDialogElement.prototype)) {
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]')) bindBackdropDismiss(dialog)
}

function control(command: ControlCommand, via: 'hotbar' | 'keyboard') {
  if (townPrompt) return
  if (command === 'pause') return togglePause()
  if (command === 'menu') return openMenu()
  if (confirmation.open || handbook.open || menu.open) return
  if (command === 'journal' && journalDialog.open) return journalDialog.close()
  if (command === 'army' && picker.open) return picker.close()
  if (worldPaused()) return
  if (command === 'journal') {
    if (!picker.open) journal?.open()
  } else if (command === 'army') {
    hotbar.openPicker()
    syncBattlePause()
  } else if (command === 'brushWidth') {
    if (drawingScale) hotbar.cycleWidth()
  } else if (drawingScale) hotbar.activateSlot(command.slot, via)
  else hotbar.activateMap(command.slot, via)
}

bindGameKeys(command => control(command, 'keyboard'), () => hotbar.moveSlot)
window.addEventListener('focus', resumeView)

function receive(data: SimulationFrame) {
  if (!wizardHp) return simulation.recycle(data)
  if (data.brushErasures) metrics?.erase(data.brushErasures)
  if (data.attempts) for (const attempt of data.attempts) {
    if (owned.has(attempt.site)) continue
    const location = attempt.site === site.id ? site : field?.byId.get(attempt.site)
    if (attempt.outcome === 'retreat') track('settlement_attempt_ended', { site: attempt.site, outcome: 'retreat' })
    else if (location) track('settlement_attempt_started', { site: location.id, kind: location.kind, difficulty: location.difficulty })
  }
  if (data.casts) for (const spell of data.casts) track('spell_cast', { spell })
  if (data.joined) map!.strays.joined(data.joined)
  map?.strays.setMagic(data.worldMagic)
  if (data.countryHits && map) {
    // When several ticks share a frame, keep damage and healing in simulation order.
    for (const hit of data.countryHits) {
      if (hit.kind === 'healing') map.strays.heal(hit, hit.radius, hit.amount)
      else {
        const losses = map.strays.fireball(hit, hit.radius, hit.damage, hit.knockback)
        if (losses.size) stats.receive(losses)
      }
    }
    autosave?.changed()
  }
  if (data.output) for (const [key, count] of data.output) metrics?.observe(key, count)
  if (data.changes) {
    stats.receive(data.changes)
    questLog?.combat(data.changes, trackedQuest)
  }
  if (data.changes || data.output || data.countryHits || data.brushErasures) {
    if (document.hidden || pageAway) stats.flush()
    if (workerPaused) metrics?.flush()
  }
  map?.activity(data, wizardHp)
  const revived = data.phoenixUsed && !phoenixUsed
  if (data.wizardHp === 0 && !sacrifice && army.abilities.has('secondLife')) {
    sacrifice = towns.find(town => town.capital)
    if (sacrifice) resolveKingdom()
  }
  if (data.wizardHp !== undefined && (data.wizardHp || !sacrifice) && (data.wizardHp !== wizardHp || revived)) {
    if (revived) {
      phoenixUsed = true
      autosave?.changed()
    }
    const damaged = data.wizardHp < wizardHp
    wizardHp = data.wizardHp
    if (!wizardHp) {
      track('wizard_died', { owned: owned.size })
      autosave?.stop()
      saveProgress(null)
      beginFall()
      return simulation.recycle(data)
    }
    wizardDirty = true
    if (revived || damaged || wizardHp === wizardHealth(army.abilities)) saveWizard()
  }
  if (data.sessionId !== sessionId) return simulation.recycle(data)
  // A disaster projection borrows the frozen snapshot buffers until the worker resumes.
  disasterView = undefined
  field?.observe(data)
  if (previous) simulation.recycle(previous)
  previous = current
  current = data
  if (data.fireballCast) spellLesson('castFireball')
  if (field && data.district !== undefined) {
    const focus = field.districts.get(data.district)!
    if (site.id !== data.district || previous?.district === undefined) {
      site = focus.site
      level = focus.level
      scene.setSheet(focus.scenery)
      screenView = map!.relative(site)
      resizePending = true
      raidSent = false
      moved()
    }
  }
  autosave?.observe(data, previous, conversionReady)
  map?.rememberBuildings(site.id, data)
  if (drawingScale && !simulationPaused()) audio.player?.damage(data, site, previous, reducedMotion.matches)
  if (previous && previous.district !== data.district) {
    simulation.recycle(previous)
    previous = undefined
  }
  if (data.pauseRequest === handbookRequest && handbook.open) {
    answerHandbook?.(data)
    answerHandbook = undefined
  }
  // The simulation has answered, so a stroke now summons troops. scripts/startup.html reads both marks.
  if (!previous) {
    canvas.inert = false
    if (menu.open) openMenu()
    performance.mark('battle-playable')
    metrics?.ready(!!workerPaused)
    if (controls.step === 'draw') metrics?.showLesson('draw')
  }
  hotbar.update(data)
  const enemiesChanged = !previous || data.guards.length !== previous.guards.length || data.hp.some((life, i) => !life && previous!.hp[i])
    || data.guards.some((g, i) => Boolean(g.hp) !== Boolean(previous!.guards[i]?.hp))
  const guardsMoved = data.guards.some((g, i) => {
    const before = previous?.guards[i]
    return g.hp && (g.x !== before?.x || g.y !== before?.y || !!g.airborne !== !!before?.airborne)
  })
  if (!previous && controls.step === 'capture') showLesson()
  const hint = data.background ? undefined : hoveredDefense()
  if (enemiesChanged || guardsMoved || data.worldMagic?.length !== previous?.worldMagic?.length
    || (hint && battleUi?.hoverChanged(data, previous, hint))) refresh()
  received = performance.now()
  if (previous) countErased(data.erasedByBrush - previous.erasedByBrush)
  if (!previous || data.neighbors) startRaid()
  if (data.neighbors) {
    field!.record(data, checkpointSite?.id)
    field!.present(data)
  } else if (!data.catastrophe && isVictory(data)) capture(site)
}

function frameAlpha(time: number): number {
  return Math.min(1, Math.max(0, (time - received) / stepMs))
}

function render(time: number) {
  if (!wizardHp) return
  const focused = !document.hidden && document.hasFocus()
  if (drawn && focused && preloadAudio) {
    preloadAudio = false
    void audio.preload().catch(warnInAdvance)
    if (controls.moveWizard) prepareFall()
  }
  if (celebrateCapture && drawn && !changing) {
    celebrateCapture = false
    audio.player?.action('capture')
    if (victory) showVictory()
  }
  advanceLesson(time)
  if (current && (pending.draw || pending.erase)) checkLessons(current)
  const paused = simulationPaused()
  map?.wizard.tick(time, paused)
  const pose = wand.pose(wizardPose, time, strokeArea !== undefined, reducedMotion.matches)
  map?.strays.advance(time, paused)
  if (drawingScale || campaign.hidden) drawBattle(time, pose)
  else if (current) drawn = true
  metrics?.frame(time)
  // A battle that is still opening comes first.
  warmUp?.frame(time, !requested && (drawn || !campaign.hidden) && focused)
  requestAnimationFrame(render)
}

function drawBattle(time: number, pose?: WizardPose) {
  const troops = drawingScale ? disasterView?.troops ?? map?.strays.troops : undefined
  const wizardVisible = !!current && drawingScale && wizard.x - site.x + screenView.cx >= -80
    && wizard.x - site.x + screenView.cx < screenView.w + 80 && (wizard.y - site.y) * projection + screenView.cy >= -24
    && (wizard.y - site.y) * projection + screenView.cy < screenView.h + 100
  const countryVisible = !!troops?.length || (wizardVisible && !campaign.hidden) || drawingScale && !!current?.worldMagic?.length
  const countryChanged = showingCountry !== countryVisible
  if (countryChanged) {
    showingCountry = countryVisible
    resizePending = true
  }
  // The camera can run after this frame. Keep the existing canvases at their world
  // positions until we can resize, reposition and paint them together.
  if (current && resizePending) {
    resizePending = false
    sizeField()
  }
  if (current && (!wizardHp || campaign.hidden || countryVisible || countryChanged || map?.visible || scene.needsGroundFrame())) {
    const snapshot = disasterView?.frame ?? current
    const prior = disasterView ? snapshot : previous
    if (snapshot.neighbors) map!.showBattles(site.id, snapshot.neighbors)
    const alpha = disasterView ? 0 : wizardHp ? frameAlpha(time) : 1
    const country = countryVisible || wizardVisible ? { origin: site, troops: troops ?? [], wizard: wizardVisible ? pose : undefined } : undefined
    scene.draw(view, prior ?? snapshot, snapshot, alpha, time, {
      district: site.id, idleSince, outer: map?.approachColumns, density: map?.density, atlasTerrain: map?.atlasTerrain,
      screen: campaign.hidden ? undefined : screenView, country,
      neighbors: () => field?.draw(site, view, prior, snapshot, alpha, time, idleSince),
    })
    if (!snapshot.background) map?.ranges?.draw(site, level, snapshot, field?.districts)
    if (!drawn) {
      drawn = true
      performance.mark('battle-drawn')
      prepareFeedback()
      audio.player?.sync()
      if (current.awaitingRaid && !raidReady) requestAnimationFrame(prepareRaid)
      if (campaign.hidden) requestAnimationFrame(openWorld)
    }
  }
}

function connectWorld() {
  void worldMap().catch(reason => report(reason, connectWorld))
}

function openWorld() {
  startGround()
  void mapScreen().then(atlas => {
    if (!wizardHp || !campaign.hidden) return
    if (holding()) {
      requestAnimationFrame(openWorld)
      return
    }
    const initial = screenView
    sizeField()
    atlas.strays.equip(army.roster[0], army.abilities, army.upgrades, army.bonuses)
    atlas.show(site, initial, view, earlyWheels.splice(0), storage)
    startRaid()
    connectWorld()
    void background().then(queue => queue.restart(), warnInAdvance)
  }).catch(reason => report(reason, openWorld))
}

if (import.meta.env.VITE_SWARM_FEEDBACK === 'true') {
  window.addEventListener('feedback-toggle', () => {
    feedbackOpen = !!document.querySelector('#feedback-dialog[open]')
    resumeView()
  })
}
if (!wizardHp) showDefeat()
else {
  showPoints()
  updateOnboarding()
  hint.hidden = !pending.draw
  startSimulation()
  void restoreBattle(site, storage?.arena)
  requestAnimationFrame(render)
}
