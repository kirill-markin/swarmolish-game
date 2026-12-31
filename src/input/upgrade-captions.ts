import { width, height } from '../upgrade-layout.ts'

// Captions scale with the wheel. Measure them once, then reserve space for the
// large unlocks before fitting stat values between their neighboring nodes.
export function arrangeCaptions(tree: HTMLElement) {
  const tiles = Array.from(tree.querySelectorAll<HTMLElement>('.upgrade-tile'), tile => {
    const text = tile.querySelector<HTMLElement>('span')!
    return {
      x: parseFloat(tile.style.left), y: parseFloat(tile.style.top),
      r: parseFloat(tile.style.getPropertyValue('--diameter')) / 2,
      text, w: text.offsetWidth / 2 + 3, h: text.offsetHeight / 2 + 2,
    }
  }).sort((a, b) => b.r - a.r)
  const captions: { x: number, y: number, w: number, h: number }[] = []
  const bodies = [{ x: width / 2, y: height / 2, r: 300 }, ...tiles]
  for (const tile of tiles) {
    const { r, text, w, h } = tile
    const nearby = bodies.filter(node => Math.abs(node.x - tile.x) < r + 2 * w + node.r + 10
      && Math.abs(node.y - tile.y) < r + 2 * h + node.r + 10)
    let placed = false
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [.65, 1], [-.65, 1], [.65, -1], [-.65, -1]]) {
      const x = tile.x + dx * (r + 6 + w), y = tile.y + dy * (r + 6 + h)
      if (nearby.some(node => Math.max(0, Math.abs(node.x - x) - w) ** 2 + Math.max(0, Math.abs(node.y - y) - h) ** 2 < (node.r + 3) ** 2)) continue
      if (captions.some(caption => Math.abs(caption.x - x) < caption.w + w && Math.abs(caption.y - y) < caption.h + h)) continue
      captions.push({ x, y, w, h })
      text.style.left = `calc(50% + ${x - tile.x}px)`
      text.style.top = `calc(50% + ${y - tile.y}px)`
      placed = true
      break
    }
    if (!placed) text.remove()
  }
}
