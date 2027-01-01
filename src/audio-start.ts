import type { AudioSource, bindBattleAudio, Volume } from './battle-audio.ts'
import { lazy } from './lazy.ts'
import { audioResource } from './locale/en/loading.ts'
import { preferences } from './preferences.ts'

// Unlock synchronously, including on a first stroke while the audio module is in flight.
export function startAudio(source: AudioSource) {
  const load = lazy(audioResource, () => import('./battle-audio.ts'))
  let player: ReturnType<typeof bindBattleAudio> | undefined
  let context: AudioContext | undefined
  let ready: Promise<void> | undefined
  let failed = false
  let collecting = false

  function collect() {
    const enabled = !!player && !failed && !!preferences.volume
    if (enabled === collecting) return
    collecting = enabled
    source.collect(enabled)
  }

  function unavailable(error: Error) {
    if (failed) return
    failed = true
    console.warn('Audio unavailable.', error)
    player?.pause()
    player = undefined
    collect()
    void context?.close()
  }

  function unlock(event: Event) {
    if (failed || !event.isTrusted || !(preferences.volume || preferences.ambience || preferences.music)) return
    if (!context) {
      if (!window.AudioContext) return unavailable(new Error('Web Audio is unsupported'))
      try {
        context = new AudioContext()
      } catch (error) {
        if (!(error instanceof DOMException)) throw error
        return unavailable(error)
      }
      ready = load().then(({ bindBattleAudio }) => {
        player = bindBattleAudio(context!, source, unavailable)
        collect()
        player.sync()
      }).catch(unavailable)
    } else if (context.state !== 'running' && !source.away() && (preferences.music || preferences.ambience || !source.paused())) {
      void context.resume().catch(unavailable)
    }
  }

  window.addEventListener('pointerdown', unlock, true)
  window.addEventListener('pointerup', unlock, true)
  window.addEventListener('keydown', unlock, true)
  return {
    get player() { return player },
    get enabled() { return collecting },
    get unavailable() { return failed || !window.AudioContext },
    changed(event: Event, key: Volume) {
      player?.changed(key)
      collect()
      unlock(event)
    },
    async regenerate(event: Event) {
      unlock(event)
      await ready
      return player?.regenerate()
    },
    async preload() {
      if (preferences.volume || preferences.ambience || preferences.music) await load()
    },
  }
}
