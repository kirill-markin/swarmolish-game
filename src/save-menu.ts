import { track } from './analytics.ts'
import { CampaignConflict } from './campaign-save.ts'
import { lazy } from './lazy.ts'
import type { exportSave, prepareImport } from './save-file.ts'

const loadFiles = lazy('save file tools', () => import('./save-file.ts'))

export type SaveAccess = {
  storage: Parameters<typeof exportSave>[0]
  stats: Parameters<typeof exportSave>[1]
  hold(): Promise<{ release(): void, stop(): void }>
  checkpoint(): Promise<void>
  reload(): void
}

export function bindSaveMenu(section: HTMLFieldSetElement, access: SaveAccess) {
  const input = section.querySelector<HTMLInputElement>('#save-file-input')!
  section.querySelector<HTMLButtonElement>('#export-save')!.onclick = () => showFileDialog(access)
  section.querySelector<HTMLButtonElement>('#import-save')!.onclick = () => input.click()
  input.onchange = event => {
    event.stopPropagation()
    const file = input.files?.[0]
    input.value = ''
    if (file) void showFileDialog(access, file)
  }
}

async function restore(access: SaveAccess, apply: Awaited<ReturnType<typeof prepareImport>>['apply']) {
  const autosave = await access.hold()
  try {
    await apply(access.storage, access.stats)
  } catch (error) {
    autosave.release()
    throw error
  }
  autosave.stop()
  track('save_imported', {})
  access.reload()
}

async function snapshot(access: SaveAccess, encode: typeof exportSave) {
  const autosave = await access.hold()
  try {
    await access.checkpoint()
    return await encode(access.storage, access.stats)
  } finally {
    autosave.release()
  }
}

function download(blob: Blob) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'swarmolish-' + new Date().toISOString().slice(0, 19).replaceAll(':', '-') + '.swarmolish'
  // Give the browser time to consume the URL after the dialog closes.
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  link.click()
  track('save_exported', {})
}

async function showFileDialog(access: SaveAccess, file?: File) {
  const dialog = document.createElement('dialog')
  dialog.id = 'save-file'
  dialog.className = 'panel'
  dialog.setAttribute('aria-labelledby', 'file-title')
  dialog.setAttribute('aria-describedby', 'file-preview')
  dialog.innerHTML = `
    <h2 id="file-title">${file ? 'Import save' : 'Export save'}</h2>
    <p id="file-preview" role="status">${file ? 'Checking file…' : 'Preparing save…'}</p>
    <form class="menu-actions" method="dialog">
      <button class="panel" autofocus>Cancel</button>
      <button id="${file ? 'confirm-import' : 'download-save'}" class="panel" type="button" disabled>${file ? 'Replace save' : 'Download'}</button>
    </form>
  `
  const preview = dialog.querySelector('#file-preview')!
  const cancel = dialog.querySelector('button')!
  const action = dialog.querySelector<HTMLButtonElement>('button[type=button]')!
  dialog.oncancel = event => {
    if (cancel.disabled) event.preventDefault()
  }
  dialog.onclose = () => dialog.remove()
  document.body.append(dialog)
  dialog.showModal()

  function fail(error: unknown) {
    track('game_error', { kind: file ? 'import' : 'export' })
    console.error('Cannot transfer game progress.', { error })
    preview.textContent = error instanceof CampaignConflict ? 'Progress changed in another tab. Reload and try again.'
      : error instanceof DOMException && error.name === 'QuotaExceededError' ? 'Browser storage is full. Free up some space and try again.'
      : error instanceof Error && error.message ? error.message : 'Could not transfer progress. Try again.'
    cancel.disabled = false
    cancel.textContent = 'Close'
    action.disabled = true
    cancel.focus()
  }

  try {
    const { exportSave, prepareImport } = await loadFiles()
    if (!dialog.open) return
    if (file) {
      const controller = new AbortController()
      dialog.addEventListener('close', () => controller.abort(), { once: true })
      const { campaign, savedAt, apply } = await prepareImport(file, controller.signal)
      if (!dialog.open) return
      preview.textContent = [
        'This replaces your progress and statistics in this browser. The game will reload.',
        '',
        'Saved ' + new Date(savedAt).toLocaleString(),
        `Settlements: ${campaign.owned.length} · Upgrade points: ${campaign.points}`,
      ].join('\n')
      action.onclick = () => {
        action.disabled = cancel.disabled = true
        preview.textContent = 'Restoring save…'
        void restore(access, apply).catch(fail)
      }
    } else {
      cancel.disabled = true
      const blob = await snapshot(access, exportSave)
      preview.textContent = 'Your campaign, troops, battles and statistics are ready. Import the file in another browser to continue playing there.'
      action.onclick = () => {
        try {
          download(blob)
          dialog.close()
        } catch (error) {
          fail(error)
        }
      }
    }
    cancel.disabled = action.disabled = false
    cancel.focus()
  } catch (error) {
    if (dialog.open) fail(error)
  }
}
