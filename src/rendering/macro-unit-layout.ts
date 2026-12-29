import type { Race } from '../content/races.ts'
import type { UnitArt } from '../content/units.ts'

export const eyeWidth = 224, eyeHeight = 168
export const irises = ['ember', 'coals', 'jade', 'furnace', 'amber', 'moss', 'marine', 'hazel', 'horse', 'visor', 'lens', 'bell'] as const
export type Iris = typeof irises[number]
export type Mark = [x: number, y: number]
export const reliefSize = 192, reliefColumns = 8, reliefTop = (irises.length + 1) * eyeHeight
export const surfaceSize = 256, surfaceTop = reliefTop + 4 * reliefSize
export type Ornament = [x: number, y: number, rx: number, ry: number, tilt: number, panel: number]
export type BodyGuide = [x: number, y: number, visible: boolean]
export type BodyGuides = Record<'shoulder' | 'back' | 'leg' | 'haunch' | 'tail' | 'wing', BodyGuide>
export type Study = {
  ornaments: Ornament[]
  body: BodyGuides
  mirroredBody?: BodyGuides & { paw: BodyGuide }
  surface: string[]
  u: number, v: number, width: number, height: number, left: number, top: number
  eye: Mark, other?: Mark, crown: Mark, chest: Mark, paw: Mark
  horse?: Mark, otherHorse?: Mark, horseVisible: boolean
  hiddenOther?: Mark, hiddenOtherHorse?: Mark
  visible: boolean, partial: boolean
  horns?: [Mark, Mark]
}
export type Registration = [column: number, dx: number, dy: number, signedWidth: number, base: number, lean: number, crouch: number]
export type MacroLayout = {
  side: number, drawings: Study[], poses: Registration[], fps: number
}
export const designs: Record<Race, Record<UnitArt, [Iris, number]>> = {
  demons: {
    worker: ['ember', 14], infantry: ['coals', 9], archer: ['coals', 8], infantryVeteran: ['coals', 8],
    archerVeteran: ['coals', 6], medic: ['jade', 7], infantryElite: ['furnace', 14], archerElite: ['coals', 11],
    engineer: ['lens', 12], fast: ['ember', 11], flier: ['ember', 11], guard0: ['ember', 8],
    veteranGuard: ['coals', 8], eliteGuard: ['coals', 6], legendary: ['ember', 12],
  },
  humans: {
    worker: ['hazel', 8], infantry: ['marine', 8], archer: ['moss', 8], infantryVeteran: ['hazel', 7],
    archerVeteran: ['amber', 8], medic: ['marine', 8], infantryElite: ['marine', 7], archerElite: ['hazel', 7],
    engineer: ['moss', 7], fast: ['marine', 5.5], flier: ['moss', 7], guard0: ['amber', 9],
    veteranGuard: ['hazel', 5.5], eliteGuard: ['visor', 12], legendary: ['bell', 13],
  },
}

export function lidFrame(column: number, awake: number) {
  return column === 23 || column === 31 || column === 32 ? 4 : awake
}

export function frontal(column: number) {
  return column === 6 || column === 7 || column === 12 || column === 20 || column === 24
}

function facing(s: Study, column: number) {
  return s.other ? Math.sign(s.other[0] - s.eye[0]) : column === 2 || column === 16 ? -1 : 1
}

export const slotGlint = .56
export const slotY = (x: number) => .25 * (1 - Math.abs(x))

export function eyeTarget(race: Race, art: UnitArt, s: Study, column: number): Mark {
  const [kind, span] = designs[race][art]
  if (!s.visible || kind !== 'visor' && kind !== 'furnace') return s.eye
  const glint = -slotGlint
  return [s.eye[0] + facing(s, column) * glint * span / 2, s.eye[1] + slotY(glint) * span / 2]
}

export function unitParts(race: Race, art: UnitArt, s: Study, column: number, lid: number,
  paint: (point: Mark, row: number, frame: number, width: number, height: number) => void) {
  const front = frontal(column)
  if (s.horns) {
    const sign = Math.sign(s.horns[1][0] - s.horns[0][0])
    const symmetric = front || [8,9,13,21,28].includes(column)
    paint(s.horns[0], irises.length, 0, sign * 17, 20)
    paint(s.horns[1], irises.length, 0, -sign * (symmetric ? 17 : 13), 20)
  }
  const sign = facing(s, column)
  if (s.horse && s.horseVisible) paint(s.horse, irises.indexOf('horse'), lid, sign * 5, 3.75)
  if (s.otherHorse) paint(s.otherHorse, irises.indexOf('horse'), lid, -sign * 5, 3.75)
  if (!s.visible) return
  const [iris, span] = designs[race][art]
  const row = irises.indexOf(iris)
  const frame = iris === 'bell' || iris === 'lens' ? 0 : lid
  const near = s.partial ? 5 : span
  paint(s.eye, row, frame, near * sign, near * .75)
  if (s.other) paint(s.other, row, frame === 5 ? 6 : frame === 6 ? 5 : frame,
    -sign * span * (front ? 1 : .68), span * (front ? .75 : .66))
}
