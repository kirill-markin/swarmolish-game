import { lessons, type Lesson, type Onboardings } from './onboarding.ts'
import { CampaignConflict, UnsupportedCampaignSave } from './campaign-save.ts'
import { preferences, savePreferences } from './preferences.ts'
import type { PlayerColor } from './content/player-color.ts'
import { playerColors } from './content/player-palette.ts'
import { bindSaveMenu, type SaveAccess } from './save-menu.ts'
import * as text from './locale/en/menu.ts'
import { track } from './analytics.ts'
import type { startAudio } from './audio-start.ts'
import { legalLinks } from './legal.ts'
import type { KingdomStats } from './kingdom-stats.ts'
import { showCampaignVictory } from './campaign-victory.ts'
import './game-menu.css'

const channels = ['volume', 'ambience', 'music'] as const
const menuMarkup = `
  <fieldset>
    <legend>${text.sound}</legend>
    ${channels.map(key => `
      <label><span>${text[key]}</span><input type="range" id="${key}" min="0" max="100"><output for="${key}"></output></label>
    `).join('')}
    <button id="regenerate-music" type="button" class="panel">${text.regenerateMusic}</button>
  </fieldset>
  <fieldset id="player-color">
    <legend>${text.playerColor}</legend>
    <div></div>
  </fieldset>
  <fieldset>
    <legend>${text.graphics}</legend>
    <label><input type="checkbox" id="numbers"> ${text.numbers}</label>
    <label><input type="checkbox" id="effects"> ${text.effects}</label>
  </fieldset>
  <p id="preferences-error" role="status"></p>
  <fieldset id="save-files">
    <legend>${text.saveFile}</legend>
    <div class="menu-actions">
      <button id="export-save" class="panel" aria-haspopup="dialog">${text.exportButton}</button>
      <button id="import-save" class="panel" aria-haspopup="dialog">${text.importButton}</button>
      <input id="save-file-input" type="file" accept=".swarmolish" hidden>
    </div>
  </fieldset>
  <div id="analytics-settings" hidden></div>
  <button id="open-advanced" class="panel" aria-haspopup="dialog" aria-controls="advanced">${text.advanced}</button>
  <button id="reset-progress" class="panel" aria-haspopup="dialog" aria-controls="reset-confirmation">${text.reset}</button>
`

export function bindGameMenu(content: HTMLElement, confirmation: HTMLDialogElement,
  audio: ReturnType<typeof startAudio>,
  eraseProgress: (() => Promise<void>) | undefined,
  playerColor: PlayerColor, setPlayerColor: (color: PlayerColor) => void,
  onboarding: () => { pending: Onboardings, questUnavailable: boolean, fireballOwned: boolean },
  setLesson: ((lesson: Lesson, enabled: boolean) => void) | undefined, files: SaveAccess | undefined) {
  const template = document.createElement('template')
  template.innerHTML = menuMarkup
  const body = template.content
  if (import.meta.env.VITE_SWARM_ANALYTICS === 'true') body.querySelector('#analytics-settings')!.after(legalLinks())
  const regenerate = body.querySelector<HTMLButtonElement>('#regenerate-music')!
  function updateMusicButton() {
    regenerate.disabled = audio.unavailable || !preferences.music
  }
  regenerate.onclick = async event => {
    if (await audio.regenerate(event)) track('music_regenerated', {})
    updateMusicButton()
  }
  const palette = body.querySelector<HTMLFieldSetElement>('#player-color')!
  const swatches = palette.querySelector('div')!
  for (const color of Object.keys(playerColors) as (keyof typeof playerColors)[]) {
    const input = document.createElement('input')
    input.type = 'radio'
    input.name = 'player-color'
    input.value = color
    input.ariaLabel = input.dataset.tooltip = text.colorNames[color]
    input.style.backgroundColor = playerColors[color]
    input.checked = playerColors[color] === playerColor.toLowerCase()
    input.onchange = event => {
      event.stopPropagation()
      setPlayerColor(playerColors[color])
      track('player_color_changed', { color })
    }
    swatches.append(input)
  }
  for (const key of channels) {
    const slider = body.querySelector<HTMLInputElement>('#' + key)!
    const output = body.querySelector<HTMLOutputElement>(`output[for="${key}"]`)!
    slider.valueAsNumber = preferences[key]
    output.value = text.volumeLevel(preferences[key])
    slider.oninput = event => {
      preferences[key] = slider.valueAsNumber
      output.value = text.volumeLevel(preferences[key])
      audio.changed(event, key)
      updateMusicButton()
    }
    slider.onchange = () => track('audio_changed', { kind: key === 'volume' ? 'effects' : key, percent: preferences[key] })
  }
  for (const key of ['numbers', 'effects'] as const) {
    const input = body.querySelector<HTMLInputElement>('#' + key)!
    input.checked = preferences[key]
    input.onchange = () => { preferences[key] = input.checked }
  }
  const warning = body.querySelector('#preferences-error')!
  content.onchange = () => {
    try {
      savePreferences()
      warning.textContent = ''
    } catch (error) {
      console.warn('Cannot save game settings.', error)
      warning.textContent = text.temporarySettings
    }
  }
  const saves = body.querySelector<HTMLFieldSetElement>('#save-files')!
  if (import.meta.env.VITE_SWARM_SAVE_FILES !== 'true') saves.remove()
  else if (files) bindSaveMenu(saves, files)
  body.querySelector<HTMLButtonElement>('#reset-progress')!.onclick = showResetConfirmation

  const advanced = document.querySelector<HTMLDialogElement>('#advanced')!
  advanced.insertAdjacentHTML('afterbegin', `
    <div class="menu-heading">
      <h2 id="advanced-title">${text.advanced}</h2>
      <form method="dialog"><button class="panel dialog-close" autofocus>×</button></form>
    </div>
    <fieldset id="onboardings"><legend>${text.onboardings}</legend></fieldset>
  `)
  advanced.querySelector('button')!.ariaLabel = text.closeAdvanced
  const section = advanced.querySelector('#onboardings')!
  const settings = setLesson ? lessons.map(key => {
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.id = 'onboarding-' + key
    input.onchange = () => setLesson(key, input.checked)
    label.append(input, text.lessonNames[key])
    section.append(label)
    return { key, input }
  }) : []
  const openAdvanced = body.querySelector<HTMLButtonElement>('#open-advanced')!
  openAdvanced.hidden = !setLesson
  openAdvanced.onclick = () => {
    const { pending, questUnavailable, fireballOwned } = onboarding()
    for (const { key, input } of settings) {
      input.checked = pending[key]
      input.disabled = key === 'starQuest' && questUnavailable || key === 'upgrade' && fireballOwned
    }
    advanced.showModal()
  }

  confirmation.innerHTML = `
    <h2 id="reset-title">${text.resetTitle}</h2>
    <p id="reset-description">${setLesson ? text.resetCampaign : text.resetGame}</p>
    <form class="menu-actions" method="dialog">
      <button id="cancel-reset" class="panel" autofocus>${text.cancel}</button>
      <button id="confirm-reset" class="panel" type="button">${text.confirmReset}</button>
    </form>
    <p id="reset-error" role="status"></p>
  `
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
      resetError.textContent = text.unavailable
      return
    }
    confirmReset.disabled = cancelReset.disabled = true
    resetError.textContent = text.resetting
    try {
      await eraseProgress()
    } catch (error) {
      console.error('Cannot reset campaign progress.', { error })
      resetError.textContent = error instanceof CampaignConflict
        ? text.resetConflict
        : error instanceof UnsupportedCampaignSave ? error.message
        : text.resetFailed
      confirmReset.disabled = cancelReset.disabled = false
      cancelReset.focus()
    }
  }
  content.append(body)

  function show(ready: boolean) {
    updateMusicButton()
    palette.disabled = !ready
    if (audio.unavailable) for (const slider of content.querySelectorAll<HTMLInputElement>('input[type=range]')) {
      slider.disabled = true
      slider.ariaDescription = slider.dataset.tooltip = text.audioUnavailable
    }
    openAdvanced.disabled = !ready
    saves.disabled = !ready || !files
  }

  function showVictory(stats: KingdomStats, settlements: number, resume: () => void) {
    showCampaignVictory(stats, settlements, showResetConfirmation, resume)
  }

  return { show, showVictory }
}
