import { lazy } from '../lazy.ts'
import type { Erasure, GameSnapshot, Point } from '../world.ts'
import type { DefenseReply, GameCommand, WorkerReply } from './worker-protocol.ts'

export type DepartureGroup = { origin?: Point, troops: Erasure[] }
export type SimulationFrame = GameSnapshot & { zoomOut?: DepartureGroup[], wand?: Point }

export function bindSimulation(worker: Worker, receive: (snapshot: SimulationFrame) => void, fail: (event: ErrorEvent, failure: Error) => void) {
  let finishPreparation: ((reply: DefenseReply) => void) | undefined
  const send = (command: GameCommand) => worker.postMessage(command, command.type === 'summon' ? [command.reply] : [])
  const prepareDefenses = lazy('battle defenses', () => new Promise<void>((resolve, reject) => {
    send({ type: 'prepare-defenses' })
    finishPreparation = reply => {
      if (reply.type === 'defenses-ready') resolve()
      else reject(new Error(reply.message))
    }
  }))

  function prepared(reply: DefenseReply): void {
    const finish = finishPreparation
    finishPreparation = undefined
    finish?.(reply)
  }

  let draining: Promise<void> | undefined
  let failure: Error | undefined
  let finishDrain: ((error?: Error) => void) | undefined
  function drain(): Promise<void> {
    if (failure) return Promise.reject(failure)
    return draining ??= new Promise<void>((resolve, reject) => {
      send({ type: 'drain' })
      finishDrain = error => {
        draining = undefined
        finishDrain = undefined
        if (error) reject(error)
        else resolve()
      }
    })
  }

  worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
    if (!('type' in data)) receive(data)
    else if (data.type === 'drained') finishDrain?.()
    else prepared(data)
  }
  worker.onerror = event => {
    failure = new Error((event.message || 'The simulation worker stopped.') + ' Reload the page to continue.')
    prepared({ type: 'defenses-failed', message: failure.message })
    finishDrain?.(failure)
    fail(event, failure)
  }

  function recycle({ data, neighbors }: GameSnapshot) {
    const buffer = data.buffer
    const others = neighbors?.map(({ frame }) => frame.data.buffer)
    worker.postMessage({ type: 'recycle', buffer, others } satisfies GameCommand, [buffer, ...others ?? []])
  }

  return { send, recycle, prepareDefenses, drain }
}
