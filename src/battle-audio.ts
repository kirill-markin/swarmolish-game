import { audioResource } from './locale/en/loading.ts'
import { preferences } from './preferences.ts'
import { lazy } from './lazy.ts'
import type { BattleSounds, Camera, createBattleSounds } from './audio.ts'
import type { GameSnapshot, Point } from './world.ts'
import type { Calm } from './warm-up.ts'

export function bindBattleAudio(camera: () => Camera, district: (id: number) => Point) {
  let disableMute: (() => void) | undefined
  let failed = false
  let context: AudioContext | undefined
  let sounds: ReturnType<typeof createBattleSounds> | undefined
  let pending: BattleSounds[] | undefined
  const preload = lazy(audioResource, async () => {
    const { createBattleSounds } = await import('./audio.ts')
    const player = sounds = createBattleSounds(camera)
    if (pending && context) player.damage(context, pending)
    pending = undefined
    return player
  })

  function unavailable(error: Error) {
    console.warn('Battle sounds unavailable', error)
    pending = undefined
    failed = true
    disableMute?.()
  }

  function bindMute(checkbox: HTMLInputElement, unavailableTitle: string) {
    disableMute = () => {
      checkbox.checked = checkbox.disabled = true
      checkbox.title = unavailableTitle
    }
    checkbox.checked = preferences.mute
    if (failed) disableMute()
    checkbox.onchange = event => {
      preferences.mute = checkbox.checked
      if (checkbox.checked) stop()
      else unlock(event)
    }
  }

  function unlock(event: Event) {
    if (!event.isTrusted || failed || preferences.mute) return
    if (!window.AudioContext) return unavailable(new Error('Web Audio is unsupported'))
    if (!context) {
      try {
        context = new AudioContext()
      } catch (error) {
        if (!(error instanceof DOMException)) throw error
        return unavailable(error)
      }
    }
    if (context.state !== 'running') context.resume().catch(unavailable)
  }

  function stop() {
    pending = undefined
    sounds?.stop()
  }

  function damage(frame: GameSnapshot, origin: Point) {
    if (!context || context.state !== 'running' || failed || preferences.mute || !preferences.volume || document.hidden) return
    let battles: BattleSounds[] | undefined
    if (frame.impacts) battles = [{ origin, impacts: frame.impacts }]
    if (frame.neighbors) for (const { id, frame: other } of frame.neighbors) {
      if (other.impacts) (battles ??= []).push({ origin: district(id), impacts: other.impacts })
    }
    if (!battles) return
    if (sounds) return sounds.damage(context, battles)
    pending = battles
    void preload().catch(unavailable)
  }

  window.addEventListener('pointerdown', unlock)
  window.addEventListener('pointerup', unlock)
  window.addEventListener('keydown', unlock)
  return { bindMute, damage, move: () => sounds?.move(), stop, preload, prepare: async (calm: Calm) => (await preload()).prepare(calm) }
}
