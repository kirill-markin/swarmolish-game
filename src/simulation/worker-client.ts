import { defensesResource } from '../locale/en/loading.ts'
import { lazy } from '../lazy.ts'
import type { GameSnapshot, Level } from '../world.ts'
import type { NativeWorld } from './native-terrain.ts'
import type { SavedHorde } from './battle-horde.ts'
import { needsDefenses, type DefenseReply } from './worker-protocol.ts'
import type { SimulationCommand, SimulationReply, SimulationSave } from './worker-save.ts'

export function openingAssets(level: Level, saved: SavedHorde | undefined) {
  const starter = !needsDefenses(level) && !(saved && !saved.awaitingRaid && !saved.cleared)
  // Restored raids still emit guard slots after every Peasant has fallen.
  return { starter, battleUi: !starter || !!saved?.guards }
}

export function bindSimulation(worker: Worker, receive: (snapshot: GameSnapshot) => void, fail: (event: ErrorEvent, failure: Error) => void,
  world?: NativeWorld) {
  let finishPreparation: ((reply: DefenseReply) => void) | undefined
  const send = (command: SimulationCommand) => worker.postMessage(command, 'reply' in command ? [command.reply] : [])
  const prepareDefenses = lazy(defensesResource, () => new Promise<void>((resolve, reject) => {
    send({ type: 'prepare-defenses', world })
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

  let saving: { resolve: (save: SimulationSave) => void, reject: (error: Error) => void } | undefined
  async function saveSimulation(): Promise<SimulationSave> {
    if (failure) throw failure
    await prepareDefenses()
    if (failure) throw failure
    if (saving) throw new Error('A battle save is already in progress.')
    return new Promise((resolve, reject) => {
      send({ type: 'save' })
      saving = { resolve, reject }
    })
  }

  worker.onmessage = ({ data }: MessageEvent<SimulationReply>) => {
    if (!('type' in data)) receive(data)
    else if (data.type === 'drained') finishDrain?.()
    else if (data.type === 'saved') {
      saving!.resolve(data.state)
      saving = undefined
    } else prepared(data)
  }
  worker.onerror = event => {
    failure = new Error((event.message || 'The simulation worker stopped.') + ' Reload the page to continue.')
    prepared({ type: 'defenses-failed', message: failure.message })
    finishDrain?.(failure)
    saving?.reject(failure)
    saving = undefined
    fail(event, failure)
  }

  function recycle({ data, neighbors }: GameSnapshot) {
    const buffer = data.buffer
    const others = neighbors?.map(({ frame }) => frame.data.buffer)
    worker.postMessage({ type: 'recycle', buffer, others } satisfies SimulationCommand, [buffer, ...others ?? []])
  }

  return { send, recycle, prepareDefenses, drain, saveSimulation }
}
