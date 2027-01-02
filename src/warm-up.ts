import type { Kingdom, Location } from './generation/campaign.ts'
import { needsDefenses } from './simulation/worker-protocol.ts'
import type { Level } from './world.ts'

// Resolves on the next frame that leaves time to spare. Await it between slices of main-thread work.
export type Calm = () => Promise<void>
type Step = (calm: Calm) => Promise<unknown>

export async function warmBattle(world: Kingdom, owned: ReadonlyMap<number, Location>, site: Location, calm: Calm,
  battleAt: (site: Location) => Promise<Level>, prepareArt: (level: Level) => Promise<unknown>, prepareDefenses: () => Promise<void>) {
  const next = world.frontier(new Map(owned).set(site.id, site)).values().next().value
  if (!next) return
  await calm()
  const level = await battleAt(next)
  const art = prepareArt(level)
  try {
    await Promise.all([art, needsDefenses(level) && prepareDefenses()])
  } catch (reason) {
    // The warm-up queue has a single frame continuation. Finish pending art before the next step can use it.
    await Promise.allSettled([art])
    throw reason
  }
}

type Steps = Readonly<{
  currentArt: Step
  laterScreens: readonly Step[]
  victoryMap: () => Promise<{ warmMarkers: Step }>
  nextBattle: Step
  laterArt: Step
  extras: readonly Step[]
}>

// Milliseconds between frames, averaged over about ten of them.
const smoothing = .1
const longestFrame = 100
const steadyFrame = 20
// Some displays and power savers never go faster than this.
const cappedFrame = 1000 / 30
const slowdown = 1.4

// Loads everything the player may need next, one step at a time and behind the screen in use.
export function createWarmUp(steps: Steps, report: (reason: unknown) => void) {
  let pass = 0
  let proceed: (() => void) | undefined
  let last: number | undefined
  let average = longestFrame
  let best = cappedFrame

  async function run(queue: readonly Step[], nextCalm: Calm): Promise<void> {
    for (const step of queue) {
      await nextCalm()
      try {
        await step(nextCalm)
      } catch (reason) {
        report(reason)
      }
    }
  }

  function restart(): void {
    const { currentArt, laterScreens, victoryMap, nextBattle, laterArt, extras } = steps
    const current = ++pass
    proceed = undefined
    const markers: Step = async calm => (await victoryMap()).warmMarkers(calm)
    void run([currentArt, ...laterScreens, victoryMap, nextBattle, laterArt, ...extras, markers],
      () => new Promise(resolve => { if (current === pass) proceed = resolve }))
  }

  // Call it on every frame of the current screen.
  function frame(time: number, focused: boolean): void {
    if (last !== undefined) average += (Math.min(longestFrame, time - last) - average) * smoothing
    last = time
    best = Math.min(best, average)
    const steady = focused && average < Math.max(steadyFrame, slowdown * best)
    if (!steady) return
    const next = proceed
    proceed = undefined
    next?.()
  }

  return { restart, frame }
}
