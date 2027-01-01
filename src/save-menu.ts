import { track, trackFailure } from './analytics.ts'
import { CampaignConflict } from './campaign-save.ts'
import * as text from './locale/en/menu.ts'
import { lazy } from './lazy.ts'
import type { exportSave, prepareImport } from './save-file.ts'

const loadFiles = lazy(text.saveTools, () => import('./save-file.ts'))

export type SaveAccess = {
  storage: Parameters<typeof exportSave>[0]
  stats: Parameters<typeof exportSave>[1]
  hold(): Promise<{ release(): void, stop(): void }>
  checkpoint(): Promise<boolean | undefined>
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
    if (!await access.checkpoint()) throw new Error(text.checkpointFailed)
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
    <h2 id="file-title">${file ? text.importTitle : text.exportTitle}</h2>
    <p id="file-preview" role="status">${file ? text.checking : text.preparing}</p>
    <form class="menu-actions" method="dialog">
      <button class="panel" autofocus>${text.cancel}</button>
      <button id="${file ? 'confirm-import' : 'download-save'}" class="panel" type="button" disabled>${file ? text.replace : text.download}</button>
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
    trackFailure(file ? 'import' : 'export', error)
    console.error('Cannot transfer game progress.', { error })
    preview.textContent = error instanceof CampaignConflict ? text.transferConflict
      : error instanceof DOMException && error.name === 'QuotaExceededError' ? text.storageFull
      : error instanceof Error && error.message ? error.message : text.transferFailed
    cancel.disabled = false
    cancel.textContent = text.close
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
      preview.textContent = text.importPreview(savedAt, campaign.owned.length, campaign.points)
      action.onclick = () => {
        action.disabled = cancel.disabled = true
        preview.textContent = text.restoring
        void restore(access, apply).catch(fail)
      }
    } else {
      cancel.disabled = true
      const blob = await snapshot(access, exportSave)
      preview.textContent = text.exportReady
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
