import { shortcutForCode, shortcuts } from './hotbar-layout.ts'

export type ControlCommand = 'pause' | 'menu' | 'army' | 'journal' | 'brushWidth' | { slot: number }

export function keyCommand(key: Pick<KeyboardEvent, 'code' | 'repeat' | 'altKey' | 'metaKey' | 'ctrlKey' | 'shiftKey'>, moveSlot?: number): ControlCommand | undefined {
  if (key.repeat || key.altKey || key.metaKey || key.ctrlKey) return
  const shortcut = shortcutForCode(key.code)
  if (shortcut) {
    const slot = shortcuts.indexOf(shortcut)
    if (!key.shiftKey || slot === moveSlot) return { slot }
  }
  if (key.shiftKey) return
  if (key.code === 'Space') return 'pause'
  if (key.code === 'Escape') return 'menu'
  if (key.code === 'KeyB') return 'army'
  if (key.code === 'KeyJ') return 'journal'
  if (key.code === 'KeyG') return 'brushWidth'
}

export function bindGameKeys(send: (command: ControlCommand) => void, moveSlot: () => number) {
  window.addEventListener('keydown', e => {
    const command = keyCommand(e, e.shiftKey ? moveSlot() : undefined)
    if (!command) return
    if (e.target instanceof HTMLButtonElement && e.target.closest('#error')) return
    if (e.target instanceof HTMLInputElement) {
      if (e.target.type === 'radio' && command === 'journal') return send(command)
      if (e.target.type !== 'checkbox' || command === 'pause') return
    }
    if (command === 'pause' || command === 'menu') {
      if (document.querySelector('dialog[open]')) return
      e.preventDefault()
    }
    send(command)
  })
}
