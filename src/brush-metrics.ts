export type PlacementCounts = { summoned: number, range: boolean, cap: boolean, cooldown: boolean }
export type BrushResult = PlacementCounts & { durationMs: number }

// One gesture can cross districts and open country. The worker and terrain probes
// may finish in either order, even after the next gesture has started.
export function measureBrush(metrics: { generation: number, brush(result: BrushResult): void }) {
  const started = performance.now()
  const generation = metrics.generation
  const result = { summoned: 0, range: false, cap: false, cooldown: false, durationMs: 0 }
  let pending = 1

  function finish() {
    if (!--pending && generation === metrics.generation) metrics.brush(result)
  }

  return {
    result,
    reserve() {
      pending++
      return finish
    },
    end() {
      result.durationMs = Math.round(performance.now() - started)
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = ({ data }: MessageEvent<PlacementCounts>) => {
        port1.close()
        result.summoned += data.summoned
        result.cap ||= data.cap
        result.cooldown ||= data.cooldown
        result.range ||= data.range
        finish()
      }
      return port2
    },
  }
}
