import { lessons, type Lesson, type Onboardings } from './onboarding.ts'
import { CampaignConflict, UnsupportedCampaignSave } from './campaign-save.ts'
import type { Race } from './content/races.ts'
import { LegacyLessonCleanupError } from './lesson.ts'
import { preferences, savePreferences } from './preferences.ts'
import './game-menu.css'

const menuMarkup = `
  <fieldset>
    <legend>Sound</legend>
    <label>Volume <input type="range" id="volume" min="0" max="100"><output for="volume"></output></label>
    <label><input type="checkbox" id="mute"> Mute sounds</label>
  </fieldset>
  <fieldset>
    <legend>Graphics</legend>
    <label><input type="checkbox" id="numbers"> Damage numbers</label>
    <label><input type="checkbox" id="effects"> Visual effects</label>
  </fieldset>
  <p id="preferences-error" role="status"></p>
  <button id="switch-faction" class="panel"></button>
  <button id="open-advanced" class="panel" aria-haspopup="dialog" aria-controls="advanced">Advanced</button>
  <button id="reset-progress" class="panel" aria-haspopup="dialog" aria-controls="reset-confirmation">Reset all progress</button>
`

const lessonNames: Record<Lesson, string> = {
  draw: 'Draw a line of units',
  erase: 'Use the Eraser',
  capture: 'Capture a settlement',
  zoom: 'Zoom all the way out',
  home: 'Return home',
  pan: 'Move the map',
  upgrade: 'Make an upgrade',
  switch: 'Switch between units',
}

export function bindGameMenu(content: HTMLElement, confirmation: HTMLDialogElement,
  bindMute: (mute: HTMLInputElement) => void, switchFaction: () => void,
  eraseProgress: (() => Promise<void>) | undefined,
  pending: () => Onboardings, setLesson: (lesson: Lesson, enabled: boolean) => void) {
  const template = document.createElement('template')
  template.innerHTML = menuMarkup
  const body = template.content
  const volume = body.querySelector<HTMLInputElement>('#volume')!
  const output = body.querySelector('output')!
  volume.valueAsNumber = preferences.volume
  const updateVolume = () => {
    preferences.volume = volume.valueAsNumber
    output.value = preferences.volume + '%'
  }
  volume.oninput = updateVolume
  updateVolume()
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
      warning.textContent = 'Settings will only apply to this session.'
    }
  }
  bindMute(body.querySelector<HTMLInputElement>('#mute')!)
  const change = body.querySelector<HTMLButtonElement>('#switch-faction')!
  change.onclick = switchFaction
  body.querySelector<HTMLButtonElement>('#reset-progress')!.onclick = showResetConfirmation

  const advanced = document.querySelector<HTMLDialogElement>('#advanced')!
  advanced.insertAdjacentHTML('afterbegin', `
    <div class="menu-heading">
      <h2 id="advanced-title">Advanced</h2>
      <form method="dialog"><button class="panel dialog-close" aria-label="Close advanced settings" autofocus>×</button></form>
    </div>
    <fieldset id="onboardings"><legend>Onboardings</legend></fieldset>
  `)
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

  confirmation.innerHTML = `
    <h2 id="reset-title">Reset all progress?</h2>
    <p id="reset-description">This erases your upgrade points, unlocks, statistics and captured territory. You’ll start a new campaign with the tutorial and first battle.</p>
    <form class="menu-actions" method="dialog">
      <button id="cancel-reset" class="panel" autofocus>Cancel</button>
      <button id="confirm-reset" class="panel" type="button">Erase and start over</button>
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

  function show(race: Race, locked: boolean, ready: boolean) {
    openAdvanced.disabled = !ready
    change.hidden = locked
    change.textContent = race === 'demons' ? 'Switch to Humans' : 'Switch to Demons'
  }

  return { show }
}
