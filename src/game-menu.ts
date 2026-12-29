import { biomeFor } from './content/biomes.ts'
import { lessons, type Lesson, type Onboardings } from './onboarding.ts'
import { objectives } from './battle-counts.ts'
import { CampaignConflict, UnsupportedCampaignSave } from './campaign-save.ts'
import { defenderUnit } from './content/creatures.ts'
import { races } from './content/races.ts'
import { unitCatalogs } from './content/units.ts'
import { LegacyLessonCleanupError } from './lesson.ts'
import { badgeSize, badgeTile, badges } from './rendering/sheet.ts'
import { portrait, type Portraits } from './roster.ts'
import type { GameSnapshot, Level } from './world.ts'
import './game-menu.css'

const menuMarkup = `
  <div id="battlefield"></div>
  <small id="defenders"></small>
  <div class="stats">
    <div>
      <small>Enemies left</small>
      <div>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path fill="#d95243" d="M9 1h8v2h-2v2H9z"/>
          <path fill="#fff1ce" d="M8 1h1v7H8zM1 6h3v2h2V6h2v2h4V6h2v2h2V6h3v6H1z"/>
          <path fill="#a6a0ad" d="M2 10h16v7h1v2H1v-2h1z"/>
          <path fill="#524154" d="M4 11h2v3H4zm10 0h2v3h-2zm-6 3h4v1h1v4H7v-4h1z"/>
        </svg>
        Strongholds <output id="keeps" aria-label="Strongholds left"></output>
      </div>
      <div>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path fill="#d95243" d="M7 1h8v2h3v4h-3V5h-4v3H7z"/>
          <path fill="#ffb632" d="M7 1h6v2H9v2H7z"/>
          <path fill="#a6a0ad" d="M6 5h7v2h2v2h2v8h-3v2H6v-2H3V9h1V7h2z"/>
          <path fill="#fff1ce" d="M6 5h5v2H6v2H4V7h2zM3 9h14v2H3zM9 11h2v8H9z"/>
          <path fill="#524154" d="M4 11h5v2H6v3H4zm7 0h5v5h-2v-3h-3z"/>
        </svg>
        Guards <output id="guards" aria-label="Guards left"></output>
      </div>
      <div>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path fill="#f2a733" d="M5 1h10v3h-1v5H6V4H5z"/>
          <path fill="#412e39" d="M7 2h6v2H7z"/>
          <path fill="#e1c298" d="M2 6h3v2h3V6h4v2h3V6h3v5h-2v6h2v2H2v-2h2v-6H2z"/>
          <path fill="#977a7e" d="M2 10h16v2H2zm11 2h3v5h-3z"/>
          <path fill="#e33539" d="M7 11h6v5h-2v2H9v-2H7z"/>
        </svg>
        Bombards <output id="towers" aria-label="Bombard towers left"></output>
      </div>
      <div hidden>
        <canvas width="20" height="20" aria-hidden="true"></canvas>
        Watchtowers <output id="watchtower" aria-label="Watchtowers left"></output>
      </div>
      <div hidden>
        <canvas width="20" height="20" aria-hidden="true"></canvas>
        Hospitals <output id="hospital" aria-label="Hospitals left"></output>
      </div>
      <div hidden>
        <canvas width="20" height="20" aria-hidden="true"></canvas>
        Barracks <output id="barracks" aria-label="Barracks left"></output>
      </div>
      <div hidden>
        <canvas width="20" height="20" aria-hidden="true"></canvas>
        Workshops <output id="workshop" aria-label="Workshops left"></output>
      </div>
      <div hidden>
        <canvas width="20" height="20" aria-hidden="true"></canvas>
        Arsenals <output id="arsenal" aria-label="Arsenals left"></output>
      </div>
      <div hidden>
        <canvas width="20" height="20" aria-hidden="true"></canvas>
        Houses <output id="house" aria-label="Houses left"></output>
      </div>
      <div hidden>
        <canvas width="20" height="20" aria-hidden="true"></canvas>
        Stables <output id="stables" aria-label="Stables left"></output>
      </div>
      <div hidden>
        <canvas width="20" height="20" aria-hidden="true"></canvas>
        Aviaries <output id="aviary" aria-label="Aviaries left"></output>
      </div>
      <div hidden>
        <canvas width="20" height="20" aria-hidden="true"></canvas>
        Menageries <output id="menagerie" aria-label="Menageries left"></output>
      </div>
    </div>
    <div>
      <small>Your army</small>
      <div>
        <canvas id="knight" width="24" height="24" aria-hidden="true"></canvas>
        Alive <output id="count" aria-label="Live troops"></output>
      </div>
      <div>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path fill="#fff1ce" d="M6 2h8v2h3v2h1v7h-3v2h-1v3H6v-3H5v-2H2V6h1V4h3z"/>
          <path fill="#b98653" d="M14 4h3v2h1v7h-3v2h-1v3H6v-2h6v-3h2v-2h2V6h-2z"/>
          <path fill="#302734" d="M4 8h4v4H4zm8 0h4v4h-4zm-3 4h2v2H9zm-1 4h1v2H8zm3 0h1v2h-1z"/>
        </svg>
        Fallen <output id="casualties" aria-label="Fallen troops"></output>
      </div>
      <div>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path fill="#996335" d="M1 17h2v-2h2v-2h2v2H5v2H3v2H1z"/>
          <path fill="#ffc756" d="M2 10h2v2h2v2h2v2h2v2H7v-2H5v-2H3v-2H2zM1 16h3v3H1z"/>
          <path fill="#9bb6cb" d="M5 11h2V9h2V7h2V5h2V3h2V1h4v5h-2v2h-2v2h-2v2h-2v2H9v2H8v-2H6z"/>
          <path fill="#fffbed" d="M5 11h2V9h2V7h2V5h2V3h2V1h4v2h-2v2h-2v2h-2v2h-2v2H9v2H7v-1H5z"/>
        </svg>
        Hits <output id="hits" aria-label="Hits"></output>
      </div>
    </div>
  </div>
  <label class="sound"><input type="checkbox" id="mute"> Mute sounds</label>
  <button id="switch-faction" class="panel"></button>
  <button id="open-advanced" class="panel" aria-haspopup="dialog" aria-controls="advanced">Advanced</button>
  <button id="reset-progress" class="panel" aria-haspopup="dialog" aria-controls="reset-confirmation">Reset all progress</button>
`

const lessonNames: Record<Lesson, string> = {
  draw: 'Draw a line of units',
  erase: 'Use the Eraser',
  capture: 'Capture a settlement',
  zoom: 'Scroll to zoom',
  pan: 'Move on the map with WASD',
  upgrade: 'Make an upgrade',
  switch: 'Switch between units',
}

type BattleMenu = Readonly<{
  level: Level
  scenery: ImageBitmap
  portraits: Portraits
  frame: GameSnapshot | undefined
}>

export function bindGameMenu(content: HTMLElement, confirmation: HTMLDialogElement,
  bindMute: (mute: HTMLInputElement) => void, switchFaction: () => void,
  eraseProgress: (() => Promise<void>) | undefined,
  pending: () => Onboardings, setLesson: (lesson: Lesson, enabled: boolean) => void) {
  const template = document.createElement('template')
  template.innerHTML = menuMarkup
  const body = template.content
  const battlefield = body.querySelector('#battlefield')!
  const defenders = body.querySelector('#defenders')!
  const knight = body.querySelector<HTMLCanvasElement>('#knight')!.getContext('2d')!
  const supports = ([...badges, 'stables', 'aviary', 'menagerie'] as const).map(kind => {
    const output = body.querySelector<HTMLOutputElement>('#' + kind)!
    const row = output.parentElement!
    const emblem = row.querySelector('canvas')!
    const badge = kind === 'stables' || kind === 'aviary' || kind === 'menagerie' ? 'barracks' : kind
    return { kind, badge, output, row, emblem }
  })
  const remaining = [
    ...(['keeps', 'guards', 'towers'] as const).map(kind => ({ kind, output: body.querySelector('#' + kind)! })),
    ...supports,
  ]
  const army = (['count', 'casualties', 'hits'] as const).map(kind => ({ kind, output: body.querySelector('#' + kind)! }))

  bindMute(body.querySelector<HTMLInputElement>('#mute')!)
  const change = body.querySelector<HTMLButtonElement>('#switch-faction')!
  change.onclick = switchFaction
  body.querySelector<HTMLButtonElement>('#reset-progress')!.onclick = showResetConfirmation

  const advanced = document.querySelector<HTMLDialogElement>('#advanced')!
  const section = advanced.querySelector('#onboardings')!
  const settings = lessons.map(key => {
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.id = 'onboarding-' + key
    input.onchange = () => setLesson(key, input.checked)
    label.append(input, lessonNames[key])
    section.append(label)
    return { key, input }
  })
  const openAdvanced = body.querySelector<HTMLButtonElement>('#open-advanced')!
  openAdvanced.onclick = () => {
    for (const { key, input } of settings) input.checked = pending()[key]
    advanced.showModal()
  }

  const cancelReset = confirmation.querySelector<HTMLButtonElement>('#cancel-reset')!
  const resetError = confirmation.querySelector<HTMLElement>('#reset-error')!
  const confirmReset = confirmation.querySelector<HTMLButtonElement>('#confirm-reset')!

  function showResetConfirmation() {
    resetError.textContent = ''
    confirmation.showModal()
  }
  confirmation.oncancel = event => {
    if (cancelReset.disabled) event.preventDefault()
  }
  confirmReset.onclick = async () => {
    if (!eraseProgress) {
      resetError.textContent = 'Campaign storage is unavailable. Reload to try again.'
      return
    }
    confirmReset.disabled = cancelReset.disabled = true
    resetError.textContent = 'Resetting progress…'
    try {
      await eraseProgress()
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
  content.append(body)
  confirmReset.disabled = false

  function update(level: Level, frame: GameSnapshot | undefined) {
    const left = objectives(level, frame)
    for (const { kind, output } of remaining) output.textContent = String(left[kind])
    for (const { kind, output } of army) output.textContent = String(frame?.[kind] ?? 0)
  }

  function show(battle: BattleMenu | undefined, race: keyof typeof races, locked: boolean, ready: boolean) {
    openAdvanced.disabled = !ready
    change.hidden = locked
    change.textContent = race === 'demons' ? 'Switch to Humans' : 'Switch to Demons'
    if (!battle) return
    const { level, scenery, portraits, frame } = battle
    battlefield.textContent = 'Difficulty ' + level.number + ' · ' + races[level.race].name + ' · ' + biomeFor(level.biome).name
    defenders.textContent = [...new Set(level.guards.map(({ creature }) => defenderUnit(creature, level.race).name))].join(' · ')
    const initial = objectives(level, undefined)
    for (const { kind, badge, row, emblem } of supports) {
      row.hidden = !initial[kind]
      if (row.hidden) continue
      const { u, v } = badgeTile(badge)
      const ctx = emblem.getContext('2d')!
      ctx.clearRect(0, 0, badgeSize, badgeSize)
      ctx.drawImage(scenery, u, v, badgeSize, badgeSize, 0, 0, badgeSize, badgeSize)
    }
    const icon = portrait(portraits, unitCatalogs[portraits.race].opening.starter)
    knight.clearRect(0, 0, icon.width, icon.height)
    knight.drawImage(icon, 0, 0)
    update(level, frame)
  }

  return { show, update, showResetConfirmation }
}
