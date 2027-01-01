import { shortcutForCode, shortcuts } from './hotbar-layout.ts'

export type ControlCommand = 'pause' | 'menu' | 'army' | 'journal' | 'brushWidth' | { slot: number }

export function keyCommand(key: Pick<KeyboardEvent, 'code' | 'repeat' | 'altKey' | 'metaKey' | 'ctrlKey' | 'shiftKey'>): ControlCommand | undefined {
  if (key.repeat || key.altKey || key.metaKey || key.ctrlKey || key.shiftKey) return
  if (key.code === 'Space') return 'pause'
  if (key.code === 'Escape') return 'menu'
  if (key.code === 'KeyB') return 'army'
  if (key.code === 'KeyJ') return 'journal'
  if (key.code === 'KeyG') return 'brushWidth'
  const shortcut = shortcutForCode(key.code)
  if (shortcut) return { slot: shortcuts.indexOf(shortcut) }
}

export function bindGameKeys(send: (command: ControlCommand) => void) {
  window.addEventListener('keydown', e => {
    const command = keyCommand(e)
    if (!command) return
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
