import { createAmbience } from './ambience.ts'
import { createBattleSounds, type ActionSound, type BattleSounds, type Camera } from './audio.ts'
import type { Kingdom } from './generation/campaign.ts'
import type { Soundscape } from './generation/soundscape.ts'
import { createMusic } from './music.ts'
import { preferences } from './preferences.ts'
import { activity, soundView, type SoundScene } from './sound-scene.ts'
import type { GameSnapshot, Point } from './world.ts'

type View = Camera & { overview: boolean, frame?: GameSnapshot }
export type AudioSource = {
  camera: () => View
  district: (id: number) => Point
  world: () => Promise<Kingdom>
  away: () => boolean
  paused: () => boolean
  collect: (enabled: boolean) => void
}

export function bindBattleAudio(context: AudioContext, { camera, district, world, away, paused }: AudioSource,
  unavailable: (error: Error) => void) {
  const sounds = createBattleSounds(camera)
  const effects = context.createGain(), score = context.createGain()
  let music: ReturnType<typeof createMusic> | undefined
  let ambience: ReturnType<typeof createAmbience> | undefined
  let timer: number | undefined
  let landscape: Soundscape = { forest: .6, town: 0, mountain: 0, water: 0, inferno: 0 }
  let scene: SoundScene | undefined
  let moved = true, pending = false
  let running: boolean | undefined
  let intensity = 0

  async function survey(view: ReturnType<typeof soundView>) {
    pending = true
    moved = false
    try {
      const plan = await world()
      if (timer !== undefined) landscape = await plan.soundscape(view.x, view.y, view.width, view.height)
    } catch (error) {
      console.warn('Cannot survey the soundscape.', error)
    } finally {
      pending = false
    }
  }

  function update() {
    const position = camera()
    const { frame, overview, site } = position
    const view = soundView(position)
    if (moved && !pending) void survey(view)
    let moving = 0, fighting = 0
    function sample(battle: GameSnapshot, origin: Point) {
      const crowd = activity(battle, origin, view, !!ambience)
      moving += crowd.moving
      fighting += crowd.fighting
    }
    if (frame && !overview) {
      sample(frame, site)
      if (frame.neighbors) for (const other of frame.neighbors) sample(other.frame, district(other.id))
    }
    intensity = overview ? 0 : Math.max(intensity * .8, Math.min(1, Math.sqrt(fighting / 24)))
    const next = { ...landscape, overview, distance: overview ? 1 : view.distance,
      battle: Math.round(intensity * 20) / 20, horde: Math.min(1, Math.sqrt(moving / 48)) }
    const previous = scene
    if (overview && !previous?.overview && ambience) sounds.pause()
    if (previous && (Object.keys(next) as (keyof SoundScene)[]).every(key => next[key] === previous[key])) return
    scene = next
    ambience?.update(next)
    music?.update(next)
  }

  function stopEffects() {
    if (!ambience) return
    effects.disconnect(context.destination)
    ambience.stop()
    ambience = undefined
    sounds.pause()
  }

  function stopMusic() {
    if (!music) return
    score.disconnect(context.destination)
    music.stop()
    music = undefined
  }

  function stopSurvey() {
    if (timer === undefined) return
    window.clearInterval(timer)
    timer = undefined
    intensity = 0
    scene = undefined
  }

  function pause() {
    if (running === false) return
    running = false
    stopSurvey()
    stopEffects()
    stopMusic()
    void context.suspend().catch(unavailable)
  }

  function sync() {
    const active = !paused()
    if (away() || !(preferences.music || active && preferences.volume)) return pause()
    if (!running) {
      running = true
      void context.resume().catch(unavailable)
    }

    if (!preferences.music) stopMusic()
    else if (!music) {
      score.gain.setValueAtTime(preferences.music / 100, context.currentTime)
      score.connect(context.destination)
      music = createMusic(context, score)
      scene = undefined
    }
    if (!active || !preferences.volume) stopEffects()
    else if (!ambience) {
      effects.gain.setValueAtTime(preferences.volume / 100, context.currentTime)
      effects.connect(context.destination)
      ambience = createAmbience(context, effects)
      scene = undefined
    }

    if (!active) {
      stopSurvey()
      if (!scene) {
        scene = { ...landscape, overview: false, distance: 0, horde: 0, battle: 0 }
        music?.update(scene)
      }
    } else if (timer === undefined) {
      moved = true
      scene = undefined
      timer = window.setInterval(update, 250)
      update()
    } else if (!scene) update()
  }

  function damage(frame: GameSnapshot, origin: Point) {
    if (!ambience) return
    let battles: BattleSounds[] | undefined
    if (frame.impacts) battles = [{ origin, impacts: frame.impacts }]
    if (frame.neighbors) for (const { id, frame: other } of frame.neighbors) {
      if (other.impacts) (battles ??= []).push({ origin: district(id), impacts: other.impacts })
    }
    if (battles) sounds.damage(context, effects, battles)
  }

  function action(kind: ActionSound) {
    if (timer === undefined) return
    if (kind === 'capture') music?.celebrate()
    if (ambience) sounds.action(context, effects, kind)
  }

  return {
    sync, damage, action, pause,
    async prepare(calm: import('./warm-up.ts').Calm) {
      if (ambience) await sounds.prepare(calm)
    },
    changed() {
      if (!preferences.volume) sounds.stop()
      if (music && preferences.music) score.gain.setTargetAtTime(preferences.music / 100, context.currentTime, .015)
      if (ambience && preferences.volume) effects.gain.setTargetAtTime(preferences.volume / 100, context.currentTime, .015)
      sync()
    },
    regenerate() {
      return music?.regenerate() ?? false
    },
    move() {
      moved = true
      if (ambience) sounds.move()
    },
  }
}
