// Give the other visible sheets up to one terrain transition to catch up.
// Panning in a new sheet must never fade out one that's already on screen.
const waitMs = 220
const fadeMs = 160

type Page = { ready?: number, revealed?: number, weight: number }

export function fadeDetails(pages: readonly Page[], time: number, waiting: boolean) {
  let first = Infinity
  for (const page of pages) {
    if (page.revealed === undefined && page.ready !== undefined) first = Math.min(first, page.ready)
  }
  const reveal = !waiting || time - first >= waitMs
  for (const page of pages) {
    if (page.revealed === undefined) {
      if (!reveal || page.ready === undefined) continue
      page.revealed = time
    }
    page.weight = Math.min(1, (time - page.revealed) / fadeMs)
  }
}
