import { directions } from '../facing.ts'

export const wizardFrame = {
  initialFacing: 2, width: 128, height: 112, left: 64, feet: 94, columns: directions, rows: 13,
  shadowRows: 33, shadowOffset: 74,
} as const

export function wizardSourceView(view: number): number {
  return view > directions / 4 && view < 3 * directions / 4 ? (3 * directions / 2 - view) % directions : view
}
