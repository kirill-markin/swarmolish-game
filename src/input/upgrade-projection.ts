import { width, height } from '../upgrade-layout.ts'
import type { TreeFrame, TreeView } from './upgrade-view.ts'

// Read the original SVG coordinates once, while all layers show the full wheel.
export function projectUpgrades(tree: HTMLElement) {
  const glow = tree.querySelector<HTMLElement>('.tree-glow')!.style
  const layers = tree.querySelectorAll<SVGSVGElement>('.constellation > svg, .branches')
  const { a, d, e, f } = layers[0].getScreenCTM()!
  const shapes = Array.from(tree.querySelectorAll<SVGGraphicsElement>('.branches > path, .future-nodes > g, .future-links'), element => {
    const box = element.getBoundingClientRect()
    return {
      element, left: (box.left - e) / a - 10, right: (box.right - e) / a + 10,
      top: (box.top - f) / d - 10, bottom: (box.bottom - f) / d + 10, visible: true,
    }
  })
  const tiles = Array.from(tree.querySelectorAll<HTMLElement>('.upgrade-tile, .player-seal, .rim-label'), element => {
    const wizard = element.classList.contains('player-seal')
    const label = element.classList.contains('rim-label')
    const radius = wizard ? 324 : label ? 0 : parseFloat(element.style.getPropertyValue('--diameter')) / 2 + 48
    const caption = element.querySelector('span')
    return {
      element, label, x: wizard ? width / 2 : Number(element.dataset.x), y: wizard ? height / 2 : Number(element.dataset.y),
      w: radius + (caption?.offsetWidth ?? 0), h: radius + (caption?.offsetHeight ?? 0), visible: true,
    }
  })
  return (frame: TreeFrame, { x, y, scale }: TreeView) => {
    glow.setProperty('--size', width * scale + 'px')
    glow.setProperty('--cx', x + width * scale / 2 + 'px')
    glow.setProperty('--cy', y + height * scale / 2 + 'px')
    const left = -x / scale, top = -y / scale
    const right = left + frame.width / scale, bottom = top + frame.height / scale
    const box = [left, top, frame.width / scale, frame.height / scale].join(' ')
    for (const layer of layers) layer.setAttribute('viewBox', box)
    for (const shape of shapes) {
      const visible = shape.right >= left && shape.left <= right && shape.bottom >= top && shape.top <= bottom
      if (shape.visible === visible) continue
      shape.visible = visible
      shape.element.style.display = visible ? '' : 'none'
    }
    tree.classList.toggle('distant', scale < .19)
    tree.classList.toggle('overview', scale < .5)
    tree.classList.toggle('detailed', scale >= .82)
    const font = Math.min(310 * scale, Math.max(12, Math.min(23, Math.min(frame.width, frame.height) * .032)))
    for (const tile of tiles) {
      const px = x + tile.x * scale, py = y + tile.y * scale
      const w = tile.label ? font * 5 : tile.w * scale
      const h = tile.label ? font * 2 : tile.h * scale
      const visible = px >= -w && px <= frame.width + w && py >= -h && py <= frame.height + h
      if (visible !== tile.visible) {
        tile.element.classList.toggle('outside', !visible)
        tile.visible = visible
        if (!visible) tile.element.style.removeProperty('transform')
      }
      if (!visible) continue
      if (tile.label) tile.element.style.fontSize = font + 'px'
      tile.element.style.transform = `translate(${px}px, ${py}px) scale(${tile.label ? 1 : scale})`
    }
  }
}
