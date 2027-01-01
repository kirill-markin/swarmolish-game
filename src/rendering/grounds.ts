import type { field } from './field.ts'
import type { Level } from '../world.ts'
import { LoadError } from '../lazy.ts'

type Field = ReturnType<typeof field>
export type Ground = Pick<Field, 'columns' | 'landmarks'> & { image: ImageBitmap, mountains: ImageBitmap | undefined }

type Painting = {
  level: Level
  ground: Ground | undefined
  // Resolves to undefined if newer battles push this one out before its turn.
  ready: Promise<Ground | undefined>
  resolve: (ground: Ground | undefined) => void
  reject: (reason: Error) => void
}

// The battle on screen and two more.
const limit = 3
// Least recently requested first.
const paintings = new Map<Level, Painting>()
let shown: Level | undefined
let active: Painting | undefined
let worker: Worker | undefined
let held = false

export function holdGround() {
  held = true
  return () => {
    held = false
    paintNext()
  }
}

function startWorker(): Worker {
  const started = new Worker(new URL('./ground.worker.ts', import.meta.url), { type: 'module' })
  started.onmessage = ({ data }: MessageEvent<Ground>) => {
    const { resolve } = active!
    active!.ground = data
    active = undefined
    resolve(data)
    paintNext()
  }
  started.onerror = event => {
    // Only the battle that needs this ground should show the failure.
    event.preventDefault()
    const { level, reject } = active!
    // A worker that failed to load never answers. Start afresh for the next battle.
    started.terminate()
    worker = active = undefined
    paintings.delete(level)
    reject(new LoadError(`Cannot paint the ground of battle ${level.number} (seed ${level.seed}): `
      + (event.message || 'the painter failed to load. Check your connection and restart the battle.'), { cause: event }))
    paintNext()
  }
  return started
}

function paintNext(): void {
  if (held || active) return
  const waiting = [...paintings.values()].filter(({ ground }) => !ground)
  active = waiting.find(({ level }) => level === shown) ?? waiting[0]
  if (!active) return
  worker ??= startWorker()
  worker.postMessage(active.level)
}

function evict(): void {
  for (const [level, painting] of paintings) {
    if (paintings.size <= limit) return
    if (level === shown || painting === active) continue
    paintings.delete(level)
    painting.ground?.image.close()
    painting.ground?.mountains?.close()
    painting.resolve(undefined)
  }
}

function createPainting(level: Level): Painting {
  let resolve!: Painting['resolve'], reject!: Painting['reject']
  const ready = new Promise<Ground | undefined>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { level, ground: undefined, ready, resolve, reject }
}

// Paints ahead of time. After a failure the next request paints again.
export function prepareGround(level: Level): Promise<Ground | undefined> {
  const painting = paintings.get(level) ?? createPainting(level)
  paintings.delete(level)
  paintings.set(level, painting)
  evict()
  paintNext()
  return painting.ready
}

// Keeps this ground open and paints it before any prepared one, until the next battle is requested.
export function requestGround(level: Level): Promise<Ground | undefined> {
  shown = level
  return prepareGround(level)
}
