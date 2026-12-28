import { lands, races, type Race } from './content/races.ts'
import { armyFor, plans, victoryPoints, type Rewards } from './progression.ts'
import { bindSpells } from './input/spells.ts'
import { showTree } from './victory.ts'
import { bindCampaign, campaign } from './campaign.ts'
import { CampaignConflict, freshCampaign, openCampaign } from './campaign-save.ts'
import { moatGeometry, overlapsWater, protectedGround } from './fort.ts'
import { battleHint, eraserHint, lineHint, objectives } from './guidance.ts'
import { LegacyLessonCleanupError, legacyLineDrawn, lineTroops } from './lesson.ts'
import { portrait } from './roster.ts'
import { defenderUnit } from './content/creatures.ts'
import { unit, unitFor } from './content/units.ts'
import { bindHotbar } from './input/hotbar.ts'
import { adjustDebugPoints, bindDebug } from './debug.ts'
import { battleBearings, battlefield, createKingdom, type Location } from './generation/campaign.ts'
import { generateLevel } from './generation/level.ts'
import { obstruction } from './terrain.ts'
import { bindCamera } from './input/camera.ts'
import { bindBrush, type BrushPreview } from './input/brush.ts'
import { bindBattleAudio } from './audio.ts'
import { badges, badgeSize, badgeTile } from './rendering/sheet.ts'
import { createScene } from './rendering/scene.ts'
import { isVictory, radius, siteSpec, stepMs, type GameCommand, type GameSnapshot, type Level, type Point, type Tool, type View } from './world.ts'

const error = document.querySelector<HTMLElement>('#error')!

function report(message: string) {
  error.textContent = message
  error.hidden = false
}

function newSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0]
}

window.addEventListener('error', event => report(event.message))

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

const canvas = document.querySelector<HTMLCanvasElement>('#game')!
const scene = createScene(canvas, document.querySelector<HTMLCanvasElement>('#ground')!)
const audio = bindBattleAudio()
const icon = document.querySelector<HTMLCanvasElement>('#knight')!.getContext('2d')!
icon.drawImage(scene.sheet, 4 * 32 + 7, 2, 18, 22, 0, 0, 18, 22)
const battleTitle = document.querySelector('#menu-title')!
const resume = document.querySelector<HTMLButtonElement>('#resume')!
const resumeLabel = document.querySelector('#resume-label')!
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
  const { u, v } = badgeTile(badge)
  emblem.getContext('2d')!.drawImage(scene.sheet, u, v, badgeSize, badgeSize, 0, 0, badgeSize, badgeSize)
  return { kind, output, row, emblem }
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
const showMap = bindCampaign(kingdom, owned, train)
const opening = document.querySelector<HTMLDialogElement>('#opening')!
const worker = new Worker(new URL('./simulation/worker.ts', import.meta.url), { type: 'module' })
worker.onerror = event => {
  if (opening.open) {
    opening.append(error)
    for (const button of opening.querySelectorAll<HTMLButtonElement>('[data-race]')) button.disabled = true
  }
  report(event.message || 'The simulation worker failed to start.')
}
const send = (cmd: GameCommand) => worker.postMessage(cmd)

const spells = bindSpells(spell => {
  if (!battleBlocked()) send({ type: 'cast', spell })
})
let race = progress.race
let army: ReturnType<typeof armyFor>
let selected: Tool | undefined
let lineDrawn = progress.lineDrawn
const teaching = () => !lineDrawn && selected !== 'eraser'

const hotbar = bindHotbar(scene.sheet, tool => {
  selected = tool
  canvas.inert = false
  canvas.classList.toggle('empty', tool === undefined)
  if (canvas.classList.contains('panning')) camera.setPan(false)
  hint.hidden = tool === undefined
  if (tool === undefined) stop()
  else send({ type: 'select', tool })
  showObjectives()
  refresh()
}, () => stop())

let level: Level
let view: View
let sessionId = 0
let previous: GameSnapshot | undefined
let current: GameSnapshot | undefined
let received = 0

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
    const index = current.guards.findIndex((guard, i) => guard.hp && touches(guard, level.guards[i].creature.body.radius))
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

function battleBlocked() {
  return !sessionId || pageAway || document.hidden || !document.hasFocus()
    || !campaign.hidden || menu.open || confirmation.open || training.open || picker.open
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
const debug = bindDebug(import.meta.env.DEV && import.meta.env.VITE_DEBUG !== 'false', {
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

function load(next: Level) {
  if (!race) throw new Error('Choose a faction before starting a battle.')
  audio.stop()
  camera.center(next.buildings[0])
  if (army?.playerRace !== race) {
    const faction = race
    document.querySelector('#demo div')!.replaceChildren(...Array.from({ length: lineTroops }, (_, i) => {
      const soldier = portrait(scene.sheet, faction, unit.worker)
      soldier.style.animationDelay = i / 4 + 's'
      return soldier
    }))
  }
  army = armyFor(plans[race], rewards)
  level = { ...next, ...army }
  spells.show(army.spells)
  resize()
  menu.close()
  campaign.hidden = true
  sessionId++
  workerPaused = battleBlocked()
  send({ type: 'load', sessionId, level, paused: workerPaused })
  if (previous) recycle(previous)
  if (current) recycle(current)
  previous = current = undefined
  battleTitle.textContent = site.name
  withdraw.hidden = owned.size === 0
  const spec = races[level.race]
  document.querySelector('#battlefield')!.textContent = 'Difficulty ' + level.number + ' · ' + spec.name + ' · ' + lands[level.biome]
  document.querySelector('#defenders')!.textContent = [...new Set(level.guards.map(({ creature }) => defenderUnit(creature, level.race).name))].join(' · ')
  count.textContent = casualties.textContent = hits.textContent = '0'
  hotbar.show(race, army.roster, site.id)
  hint.classList.remove('playing')
  debug.showBattle(level)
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
  debug.showPoints(upgradePoints)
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

function startBattle(destination: Location) {
  site = destination
  saveProgress(site)
  load(battlefield(kingdom, site))
}

function train(destination: Location | undefined) {
  if (!race) throw new Error('Choose a faction before preparing an expedition.')
  if (destination && !owned.size) {
    startBattle(destination)
    return
  }
  const expedition = destination && {
    destination,
    start: () => startBattle(destination),
  }
  showTree(expedition, race, rewards, upgradePoints, scene.sheet, (faction, purchased, balance) => {
    race = faction
    rewards = purchased
    upgradePoints = balance
    saveProgress(null)
    showPoints()
  })
  syncBattlePause()
}

function returnToMap() {
  menu.close()
  canvas.inert = true
  hotbar.hide()
  spells.hide()
  hint.classList.add('playing')
  showPoints()
  replay.hidden = !owned.size
  showMap(lastVictory ?? kingdom.capital)
  syncBattlePause()
  debug.showBattle(undefined)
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
menu.onclose = confirmation.onclose = training.onclose = picker.onclose = syncBattlePause
document.querySelector('#open-army')!.addEventListener('click', syncBattlePause)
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
  if (opening.open || confirmation.open || training.open || picker.open) return
  if (sessionId && campaign.hidden && e.code === 'KeyR') reset()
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
window.addEventListener('resize', () => { if (level) resize() })
document.addEventListener('visibilitychange', syncBattlePause)
window.addEventListener('blur', syncBattlePause)
window.addEventListener('focus', syncBattlePause)

worker.onmessage = ({ data }: MessageEvent<GameSnapshot>) => {
  if (data.sessionId !== sessionId || !campaign.hidden) return recycle(data)
  if (previous) recycle(previous)
  previous = current
  current = data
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
  if (isVictory(data)) winBattle()
  hint.classList.toggle('playing', !campaign.hidden || (data.count > 0 && !teaching()))
}

function render(time: number) {
  camera.update(time)
  if (current && (campaign.hidden || time - received < 850)) {
    const alpha = Math.min(1, Math.max(0, (time - received) / stepMs))
    scene.draw(view, previous ?? current, current, alpha, time)
  }
  requestAnimationFrame(render)
}

opening.oncancel = event => event.preventDefault()
opening.onclose = () => {
  if (error.parentElement === opening) document.body.append(error)
}
for (const faction of Object.keys(races) as Race[]) {
  opening.querySelector<HTMLButtonElement>(`[data-race="${faction}"]`)!.onclick = () => {
    race = faction
    opening.close()
    startBattle(site)
  }
}
showPoints()
if (!race) opening.showModal()
else if (progress.battle) load(battlefield(kingdom, site))
else returnToMap()
requestAnimationFrame(render)
