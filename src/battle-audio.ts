import { createAmbience, createCrowd } from './ambience.ts'
import { createBattleSounds, type ActionSound, type BattleSounds, type Camera, type DisasterSound } from './audio.ts'
import type { Kingdom } from './generation/campaign.ts'
import type { Soundscape } from './generation/soundscape.ts'
import { spellCues } from './spell-cues.ts'
import type { createMusic } from './music.ts'
import { preferences } from './preferences.ts'
import { activity, soundView, type SoundScene } from './sound-scene.ts'
import type { GameSnapshot, Point } from './world.ts'

export type Volume = 'volume' | 'ambience' | 'music'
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
  const effects = context.createGain(), score = context.createGain(), environment = context.createGain()
  let music: ReturnType<typeof createMusic> | undefined
  let musicTimer: number | undefined
  let loadingMusic: Promise<void> | undefined
  let ambience: ReturnType<typeof createAmbience> | undefined
  let crowd: ReturnType<typeof createCrowd> | undefined
  let timer: number | undefined
  let landscape: Soundscape = { forest: .6, town: 0, mountain: 0, sea: 0, water: 0, inferno: 0 }
  let scene: SoundScene | undefined
  let moved = true, pending = false
  let running: boolean | undefined
  let active = false, started = false
  let intensity = 0

  async function survey(view: ReturnType<typeof soundView>) {
    pending = true
    moved = false
    try {
      const plan = await world()
      if (!ambience) {
        moved = true
        return
      }
      landscape = await plan.soundscape(view.x, view.y, view.width, view.height)
      if (scene) {
        scene = { ...scene, ...landscape }
        ambience?.update(scene)
      }
    } catch (error) {
      console.warn('Cannot survey the soundscape.', error)
    } finally {
      pending = false
      if (moved) schedule()
    }
  }

  function schedule() {
    if (timer !== undefined || (!ambience && !crowd)) return
    timer = window.setTimeout(update, 250)
  }

  function cancelUpdate() {
    if (timer === undefined) return
    window.clearTimeout(timer)
    timer = undefined
  }

  function update() {
    cancelUpdate()
    const position = camera()
    const { frame, overview, site } = position
    const view = soundView(position)
    if (moved && !pending && ambience) void survey(view)
    let moving = 0, fighting = 0
    function sample(battle: GameSnapshot, origin: Point) {
      const troops = activity(battle, origin, view)
      moving += troops.moving
      fighting += troops.fighting
    }
    if (crowd && !overview) {
      schedule()
      if (frame) {
        sample(frame, site)
        if (frame.neighbors) for (const other of frame.neighbors) sample(other.frame, district(other.id))
      }
    }
    intensity = overview || !crowd ? 0 : Math.max(intensity * .8, Math.min(1, Math.sqrt(fighting / 24)))
    const next = { ...landscape, overview, distance: overview ? 1 : view.distance,
      battle: Math.round(intensity * 20) / 20, horde: Math.min(1, Math.sqrt(moving / 48)) }
    const previous = scene
    if (overview && !previous?.overview && crowd) sounds.pauseBattle()
    const zoomed = previous?.overview !== overview || previous.distance !== next.distance
    if (!zoomed && previous.battle === next.battle && previous.horde === next.horde) return
    scene = next
    crowd?.update(next)
    if (zoomed) ambience?.update(next)
  }

  function stopEffects() {
    if (!crowd) return
    effects.disconnect(context.destination)
    crowd.stop()
    crowd = undefined
    intensity = 0
    sounds.pause()
  }

  function stopAmbience() {
    if (!ambience) return
    environment.disconnect(context.destination)
    ambience.stop()
    ambience = undefined
  }

  function loadMusic() {
    window.clearTimeout(musicTimer)
    musicTimer = undefined
    return loadingMusic ??= import('./music.ts').then(({ createMusic }) => {
      if (!running || !preferences.music) return
      score.gain.setValueAtTime(preferences.music / 100, context.currentTime)
      score.connect(context.destination)
      music = createMusic(context, score)
    }).catch(error => {
      console.warn('Cannot load the landscape score.', error)
    }).finally(() => { loadingMusic = undefined })
  }

  function stopMusic() {
    window.clearTimeout(musicTimer)
    musicTimer = undefined
    if (!music) return
    score.disconnect(context.destination)
    music.stop()
    music = undefined
  }

  function pause() {
    if (running === false) return
    running = active = false
    cancelUpdate()
    scene = undefined
    stopEffects()
    stopAmbience()
    stopMusic()
    void context.suspend().catch(unavailable)
  }

  function ambienceLevel() {
    return preferences.ambience / 100 * (active ? 1 : .6)
  }

  function sync() {
    const playing = !paused()
    if (away() || !(preferences.music || preferences.ambience || playing && preferences.volume)) return pause()
    if (!running) {
      running = true
      void context.resume().catch(unavailable)
    }
    started ||= playing
    if (active !== playing) {
      active = playing
      if (ambience) environment.gain.setTargetAtTime(ambienceLevel(), context.currentTime, .08)
      scene = undefined
    }
    if (!preferences.music) stopMusic()
    else if (started && !music && !loadingMusic && musicTimer === undefined) {
      musicTimer = window.setTimeout(loadMusic, 1500)
    }
    if (!preferences.ambience) stopAmbience()
    else if (!ambience) {
      environment.gain.setValueAtTime(ambienceLevel(), context.currentTime)
      environment.connect(context.destination)
      ambience = createAmbience(context, environment)
      scene = undefined
    }
    if (!active || !preferences.volume) stopEffects()
    else if (!crowd) {
      effects.gain.setValueAtTime(preferences.volume / 100, context.currentTime)
      effects.connect(context.destination)
      crowd = createCrowd(context, effects)
      scene = undefined
    }
    if (!crowd && !ambience) cancelUpdate()
    else if (!scene) update()
  }

  function damage(frame: GameSnapshot, origin: Point, previous: GameSnapshot | undefined, reduced: boolean) {
    if (!crowd) return
    if (previous && (frame.worldMagic || previous.worldMagic || frame.magic || previous.magic)) {
      spellCues(frame, previous, origin, reduced, (kind, point, split) => sounds.spell(context, effects, kind, point, split))
    }
    let battles: BattleSounds[] | undefined
    if (frame.impacts) battles = [{ origin, impacts: frame.impacts }]
    if (frame.neighbors) for (const { id, frame: other } of frame.neighbors) {
      if (other.impacts) (battles ??= []).push({ origin: district(id), impacts: other.impacts })
    }
    if (battles) sounds.damage(context, effects, battles)
  }

  function action(kind: ActionSound) {
    if (!active) return
    if (kind === 'capture') music?.celebrate()
    if (crowd) sounds.action(context, effects, kind)
  }

  return {
    sync, damage, action, pause,
    catastrophe(point: Point, radius: number, start: DisasterSound) {
      if (crowd) sounds.catastrophe(context, effects, point, radius, start)
    },
    async prepare(calm: import('./warm-up.ts').Calm) {
      if (crowd) await sounds.prepare(calm)
    },
    changed(key: Volume) {
      if (key === 'volume' && !preferences.volume) sounds.stop()
      if (preferences[key]) {
        const channel = key === 'music' ? score : key === 'ambience' ? environment : effects
        const level = key === 'ambience' ? ambienceLevel() : preferences[key] / 100
        channel.gain.setTargetAtTime(level, context.currentTime, .015)
      }
      sync()
    },
    async regenerate() {
      if (!running || !preferences.music || loadingMusic) return false
      if (music) return music.regenerate()
      await loadMusic()
      return !!music
    },
    move() {
      moved = true
      schedule()
      if (crowd) sounds.move()
    },
  }
}
