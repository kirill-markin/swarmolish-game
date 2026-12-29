import { lazy } from '../lazy.ts'
import type { GameSnapshot } from '../world.ts'
import type { DefenseReply, GameCommand, WorkerReply } from './worker-protocol.ts'

export function bindSimulation(worker: Worker, receive: (snapshot: GameSnapshot) => void, fail: (event: ErrorEvent) => void) {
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

  worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
    if ('type' in data) prepared(data)
    else receive(data)
  }
  worker.onerror = event => {
    prepared({ type: 'defenses-failed', message: event.message || 'The simulation worker stopped.' })
    fail(event)
  }

  // A held frame keeps its buffers, but must free its slot for the final pre-pause tick.
  const held = new WeakSet<GameSnapshot>()
  function hold(snapshot: GameSnapshot) {
    held.add(snapshot)
    send({ type: 'recycle' })
  }

  function recycle(snapshot: GameSnapshot) {
    if (held.delete(snapshot)) return
    const { data, neighbors } = snapshot
    const buffer = data.buffer
    const others = neighbors?.map(({ frame }) => frame.data.buffer)
    worker.postMessage({ type: 'recycle', buffer, others } satisfies GameCommand, [buffer, ...others ?? []])
  }

  return { send, hold, recycle, prepareDefenses }
}
