export {}

for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]')) {
  function onBackdrop(event: MouseEvent) {
    if (event.target !== dialog) return false
    const { left, top, right, bottom } = dialog.getBoundingClientRect()
    return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom
  }

  let pressedBackdrop = false
  dialog.addEventListener('pointerdown', event => {
    pressedBackdrop = event.isPrimary && event.button === 0 && onBackdrop(event)
  })
  dialog.addEventListener('click', event => {
    if (!pressedBackdrop || !event.detail || !onBackdrop(event)) return
    pressedBackdrop = false
    if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close()
  })
}
