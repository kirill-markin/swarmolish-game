import { wizardFall, wizardFrame } from './wizard-frame.ts'

function ease(t: number) {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

export function defeatScene(ms: number, reduced: boolean) {
  const focus = reduced ? 1 : ease(ms / 530)
  const frame = reduced ? wizardFall.frames - 1 : [530, 735, 900, 1060, 1180, 1280].findLastIndex(start => start <= ms)
  return {
    focus, frame, shade: ease((ms - 300) / 900),
    opacity: 1 - ease((ms - 1810) / 290),
    settle: reduced ? 1 : ease((ms - 800) / 740),
    done: ms >= 2100,
  }
}

export function bindFall(dialog: HTMLDialogElement) {
  const canvas = dialog.querySelector('canvas')!
  const w = canvas.width = wizardFall.width * wizardFall.scale
  const h = canvas.height = wizardFrame.height * wizardFall.scale
  let previous = -1
  dialog.oncancel = event => event.preventDefault()
  return (scene: ReturnType<typeof defeatScene>, zoom: number, sheet?: ImageBitmap) => {
    dialog.style.backgroundColor = `rgb(0 0 0 / ${scene.shade})`
    if (scene.frame < 0 || !sheet) return false
    if (previous !== scene.frame) {
      const ctx = canvas.getContext('2d')!
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(sheet, scene.frame * w, 0, w, h, 0, 0, w, h)
      previous = scene.frame
    }
    // Start at the standing wizard's feet, then follow his center of mass to the ground.
    const x = -wizardFall.left - 23 * scene.settle
    const y = 34 - wizardFrame.feet - 17 * scene.settle
    canvas.style.width = wizardFall.width * zoom + 'px'
    canvas.style.transform = `translate(${x * zoom}px, ${y * zoom}px)`
    canvas.style.opacity = String(scene.opacity)
    return true
  }
}
