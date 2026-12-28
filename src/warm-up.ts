// Resolves on the next frame that leaves time to spare. Await it between slices of main-thread work.
export type Calm = () => Promise<void>
export type Step = (calm: Calm) => Promise<unknown>

type Steps = Readonly<{
  currentArt: Step
  laterScreens: readonly Step[]
  victoryMap: Step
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
export function createWarmUp(steps: Steps, pausePainting: (paused: boolean) => void, report: (reason: unknown) => void) {
  let pass = 0
  let proceed: (() => void) | undefined
  let calm: boolean | undefined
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

  // Goes through the order again, where finished loads answer from their caches.
  // The previous pass ends with the load it is waiting for. A chosen battle replaces the likely next one.
  function restart(chosenBattle: Step | undefined): void {
    const { currentArt, laterScreens, victoryMap, nextBattle, laterArt, extras } = steps
    const current = ++pass
    proceed = calm = undefined
    void run(chosenBattle
      ? [chosenBattle, currentArt, ...laterScreens, laterArt, ...extras]
      : [currentArt, ...laterScreens, victoryMap, nextBattle, laterArt, ...extras],
    () => new Promise(resolve => { if (current === pass) proceed = resolve }))
  }

  // Call it on every frame of the current screen.
  function frame(time: number, focused: boolean): void {
    if (last !== undefined) average += (Math.min(longestFrame, time - last) - average) * smoothing
    last = time
    best = Math.min(best, average)
    const steady = focused && average < Math.max(steadyFrame, slowdown * best)
    if (steady !== calm) {
      calm = steady
      pausePainting(!steady)
    }
    if (!steady) return
    const next = proceed
    proceed = undefined
    next?.()
  }

  return { restart, frame }
}
