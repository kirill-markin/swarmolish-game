import type { AtlasView } from './atlas.ts'

// Opposite signs on the same axis (horizontal, vertical or zoom) mark a reversal.
function direction(from: AtlasView, to: AtlasView) {
  const scale = to.zoom / from.zoom
  if (scale >= 1.25 || scale <= .8) return scale > 1 ? 3 : -3
  const dx = (to.x - from.x) * to.zoom
  const dy = (to.y - from.y) * to.zoom
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 100) return 0
  return Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * 2
}

export function bindHomeHint(view: () => AtlasView, show: (visible: boolean) => void) {
  let timer: ReturnType<typeof setInterval> | undefined
  let nextHint = 0

  function stop() {
    if (timer === undefined) return
    clearInterval(timer)
    timer = undefined
    show(false)
  }

  function start() {
    if (timer !== undefined || Date.now() < nextHint) return
    const startTime = Date.now()
    let previous = view()
    let heading = 0, turns = 0, fast = 0
    let lastMove = startTime, lastTurn = startTime, shown = 0
    timer = setInterval(() => {
      const current = view()
      const move = direction(previous, current)
      previous = current
      const now = Date.now()
      if (move) {
        fast++
        lastMove = now
        if (move === -heading) {
          turns++
          lastTurn = now
        }
        heading = move
      }
      if (now - lastMove >= 1000 || now - lastTurn >= 1500) return stop()
      if (shown) {
        if (now - shown >= 4000) stop()
      } else if (now - startTime >= 3000 && fast >= 8 && turns >= 3 && lastTurn === now) {
        shown = now
        nextHint = now + 60_000
        show(true)
      }
    }, 250)
  }

  return { start, stop }
}
