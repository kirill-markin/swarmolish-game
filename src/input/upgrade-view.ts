import { height, width } from '../upgrade-layout.ts'
import type { Point } from '../world.ts'

export type TreeFrame = { width: number, height: number, inset: number }
// The wheel origin is in viewport pixels, even when it lies outside the frame.
export type TreeView = Point & { scale: number }
export const maxTreeScale = 2

export function fitTree(frame: TreeFrame): TreeView {
  const scale = Math.min((frame.width - 2 * frame.inset) / width, frame.height / height)
  return { x: (frame.width - width * scale) / 2, y: (frame.height - height * scale) / 2, scale }
}

function origin(value: number, space: number, inset: number): number {
  return space >= 2 * inset ? space / 2 : Math.max(space - inset, Math.min(inset, value))
}

export function moveTree(frame: TreeFrame, { x, y, scale }: TreeView): TreeView {
  return {
    x: origin(x, frame.width - width * scale, frame.inset),
    y: origin(y, frame.height - height * scale, 0),
    scale,
  }
}

export function zoomTree(frame: TreeFrame, view: TreeView, factor: number, from: Point, to: Point): TreeView {
  const scale = Math.min(maxTreeScale, view.scale * factor)
  const fit = fitTree(frame)
  if (scale <= fit.scale) return fit
  const ratio = scale / view.scale
  return moveTree(frame, {
    x: to.x - (from.x - view.x) * ratio,
    y: to.y - (from.y - view.y) * ratio,
    scale,
  })
}
