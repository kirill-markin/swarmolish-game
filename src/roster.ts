import { unitJob } from './content/unit-jobs.ts'
import type { Race } from './content/races.ts'
import { unitFor, type UnitId } from './content/units.ts'
import { portraitSize } from './rendering/unit-sheet.ts'
import { stepMs } from './world.ts'

export type Portraits = Readonly<{ bitmap: ImageBitmap, x: number, y: number }>

export function infoButton(name: string, open: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.className = 'info-button'
  button.textContent = 'i'
  button.ariaLabel = `Inspect ${name}`
  button.ariaHasPopup = 'dialog'
  button.setAttribute('aria-controls', 'handbook')
  button.onclick = open
  return button
}

export function secondsLeft(ticks: number): number {
  return Math.max(0, Math.ceil(ticks * stepMs / 1000))
}

export function recruitDescription(race: Race, id: UnitId) {
  const { name, spawnCooldownTicks } = unitFor(race, id)
  const job = unitJob(race, id)
  const cooldown = secondsLeft(spawnCooldownTicks)
  return { name, effect: cooldown ? `${job} ${cooldown}s summon cooldown.` : job }
}

export function portrait({ bitmap, x, y }: Portraits, id: UnitId) {
  const icon = document.createElement('canvas')
  icon.width = icon.height = portraitSize
  icon.setAttribute('aria-hidden', 'true')
  icon.getContext('2d')!.drawImage(bitmap, x + id * portraitSize, y, portraitSize, portraitSize, 0, 0, portraitSize, portraitSize)
  return icon
}
