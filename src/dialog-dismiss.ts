export function bindBackdropDismiss(dialog: HTMLDialogElement) {
  function onBackdrop(event: MouseEvent) {
    if (event.target !== dialog) return false
    const { left, top, right, bottom } = dialog.getBoundingClientRect()
    return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom
  }

  let pressedBackdrop = false
  dialog.addEventListener('pointerdown', event => {
    pressedBackdrop = event.isPrimary && event.button === 0 && onBackdrop(event)
  })
  dialog.addEventListener('pointercancel', () => { pressedBackdrop = false })
  dialog.addEventListener('click', event => {
    const dismiss = pressedBackdrop && event.detail > 0 && onBackdrop(event)
    pressedBackdrop = false
    if (!dismiss) return
    if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close()
  })
}
