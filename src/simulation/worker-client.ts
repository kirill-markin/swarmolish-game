import { lazy } from '../lazy.ts'
import type { GameSnapshot } from '../world.ts'
import type { DefenseReply, GameCommand, WorkerReply } from './worker-protocol.ts'

export function bindSimulation(worker: Worker, receive: (snapshot: GameSnapshot) => void, fail: (event: ErrorEvent) => void) {
  let finishPreparation: ((reply: DefenseReply) => void) | undefined
  const send = (command: GameCommand) => worker.postMessage(command)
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

  worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
    if ('type' in data) prepared(data)
    else receive(data)
  }
  worker.onerror = event => {
    prepared({ type: 'defenses-failed', message: event.message || 'The simulation worker stopped.' })
    fail(event)
  }

  function recycle({ data }: GameSnapshot) {
    const buffer = data.buffer
    worker.postMessage({ type: 'recycle', buffer } satisfies GameCommand, [buffer])
  }

  return { send, recycle, prepareDefenses }
}
