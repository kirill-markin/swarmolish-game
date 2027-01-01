import { isException, isFrame, type Diagnostic, type Frame, type GameErrorKind } from './analytics-schema.ts'
import { lastAction } from './play-metrics.ts'

function browser(agent: string): Diagnostic['browser'] {
  if (/Edg(?:A|iOS)?\//.test(agent)) return 'Edge'
  if (/(Firefox|FxiOS)\//.test(agent)) return 'Firefox'
  if (/(Chrome|CriOS)\//.test(agent)) return 'Chrome'
  if (/Safari\//.test(agent)) return 'Safari'
  return 'Other'
}

function os(agent: string): Diagnostic['os'] {
  if (/iPhone|iPad|iPod/.test(agent)) return 'iOS'
  if (agent.includes('Android')) return 'Android'
  if (agent.includes('Windows')) return 'Windows'
  if (agent.includes('Macintosh')) return 'macOS'
  if (agent.includes('Linux')) return 'Linux'
  return 'Other'
}

function coordinates(error: Error | undefined, event: ErrorEvent | undefined, assets: string) {
  const frames: Frame[] = []
  function add(url: string, line: number, column: number) {
    if (!url.startsWith(assets)) return
    const frame = { file: url.slice(assets.length), line, column }
    if (isFrame(frame)) frames.push(frame)
  }
  if (event) add(event.filename, event.lineno, event.colno)
  if (typeof error?.stack === 'string') {
    // Match only the final source position of an actual JS frame (V8, WebKit, Gecko).
    for (const row of error.stack.slice(0, 8192).split('\n')) {
      const match = /^(?:\s*at (?:.*\()?|[^@]*@)(https:\/\/[^\s()]+\.js):(\d+):(\d+)\)?$/.exec(row)
      if (!match) continue
      const [, url, line, column] = match
      if (event && url === event.filename && Number(line) === event.lineno && Number(column) === event.colno) continue
      add(url, Number(line), Number(column))
      if (frames.length === 5) break
    }
  }
  return frames
}

export function diagnostic(kind: GameErrorKind, stage: Diagnostic['stage'], reason: unknown,
  assets: string, agent: string): Diagnostic {
  // Lazy loaders and worker clients wrap failures for display to the player.
  let cause = reason
  for (let i = 0; i < 4 && cause instanceof Error; i++) {
    if (!(cause.cause instanceof Error || typeof ErrorEvent !== 'undefined' && cause.cause instanceof ErrorEvent)) break
    cause = cause.cause
  }
  const event = typeof ErrorEvent !== 'undefined' && cause instanceof ErrorEvent ? cause : undefined
  const original = event ? event.error : cause
  const error = original instanceof Error ? original : undefined
  const name = error?.name ?? event?.message.match(/^(?:Uncaught )?([A-Za-z]+Error):/)?.[1]
  return {
    kind: event && cause !== reason && kind === 'load' ? 'worker' : kind,
    stage, lastAction, browser: browser(agent), os: os(agent),
    exception: isException(name) ? name : 'Other',
    frames: coordinates(error, event, assets),
  }
}

export function errorFilter() {
  const sent = new Set<string>()
  return ({ kind, stage, exception, frames }: Diagnostic) => {
    const key = JSON.stringify([kind, stage, exception, frames[0]])
    if (sent.size >= 10 || sent.has(key)) return false
    sent.add(key)
    return true
  }
}
