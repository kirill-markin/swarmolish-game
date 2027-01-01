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
  paused: () => boolean
  collect: (enabled: boolean) => void
}

export function bindBattleAudio(context: AudioContext, { camera, district, world, paused }: AudioSource,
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
      if (running) landscape = await plan.soundscape(view.x, view.y, view.width, view.height)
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

  function pause() {
    if (running === false) return
    running = false
    window.clearInterval(timer)
    effects.gain.value = score.gain.value = 0
    if (ambience) effects.disconnect(context.destination)
    if (music) score.disconnect(context.destination)
    ambience?.stop()
    music?.stop()
    ambience = music = undefined
    sounds.pause()
    intensity = 0
    scene = undefined
    void context.suspend().catch(unavailable)
  }

  function sync() {
    if (paused() || !(preferences.volume || preferences.music)) return pause()
    if (running) return
    running = true
    void context.resume().catch(unavailable)
    if (preferences.volume) {
      effects.gain.value = preferences.volume / 100
      effects.connect(context.destination)
      ambience = createAmbience(context, effects)
    }
    if (preferences.music) {
      score.gain.value = preferences.music / 100
      score.connect(context.destination)
      music = createMusic(context, score)
    }
    moved = true
    update()
    timer = window.setInterval(update, 250)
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
    if (kind === 'capture') music?.celebrate()
    if (ambience) sounds.action(context, effects, kind)
  }

  return {
    sync, damage, action, pause,
    async prepare(calm: import('./warm-up.ts').Calm) {
      if (ambience) await sounds.prepare(calm)
    },
    changed() {
      if (running) pause()
      if (!preferences.volume) sounds.stop()
      sync()
    },
    move() {
      moved = true
      if (ambience) sounds.move()
    },
  }
}
