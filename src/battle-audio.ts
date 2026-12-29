import { preferences } from './preferences.ts'
import { lazy } from './lazy.ts'
import type { createBattleSounds } from './audio.ts'
import type { ImpactCounts } from './world.ts'
import type { Calm } from './warm-up.ts'

export function bindBattleAudio() {
  let mute: HTMLInputElement | undefined
  let failed = false
  let context: AudioContext | undefined
  let sounds: ReturnType<typeof createBattleSounds> | undefined
  let pending: [ImpactCounts, ImpactCounts] | undefined
  const preload = lazy('battle sounds', async () => {
    const { createBattleSounds } = await import('./audio.ts')
    const player = sounds = createBattleSounds()
    if (pending) damage(...pending)
    pending = undefined
    return player
  })

  function unavailable(error: Error) {
    console.warn('Battle sounds unavailable', error)
    pending = undefined
    failed = true
    disableMute()
  }

  function disableMute() {
    if (!mute) return
    mute.checked = mute.disabled = true
    mute.title = 'Audio unavailable'
  }

  function bindMute(checkbox: HTMLInputElement) {
    mute = checkbox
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

  function damage(previous: ImpactCounts, current: ImpactCounts) {
    if (!context || context.state !== 'running' || failed || preferences.mute || !preferences.volume || document.hidden) return
    if (sounds) return sounds.damage(context, previous, current)
    if (!(Object.keys(current) as (keyof ImpactCounts)[]).some(kind => current[kind] > previous[kind])) return
    pending = [pending?.[0] ?? previous, current]
    void preload().catch(unavailable)
  }

  window.addEventListener('pointerdown', unlock)
  window.addEventListener('pointerup', unlock)
  window.addEventListener('keydown', unlock)
  return { bindMute, damage, stop, preload, prepare: async (calm: Calm) => (await preload()).prepare(calm) }
}
