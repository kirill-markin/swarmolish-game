import type { Race } from '../content/races.ts'
import { projection } from '../world-core.ts'
import { groundOffset } from './magic-tiles.ts'

export const heralds = {
  found: 'raiseSettlement', raise: 'raiseSettlement', convert: 'transfiguration', autoFound: 'divineConquest',
  ally: 'alliance', capital: 'capital', teleport: 'teleport', secondLife: 'secondLife',
} as const
export type Ceremony = keyof typeof heralds | 'depart'
export const lights = ['star', 'presence', 'pillar', 'lava', 'infernalGate', 'portal', 'resurrection'] as const
type Light = typeof lights[number]
type Stamp = (light: Light, x: number, y: number, size: number, opacity: number) => void

const tau = Math.PI * 2
const clamp = (v: number) => Math.min(1, Math.max(0, v))
const ease = (v: number) => 1 - (1 - clamp(v)) ** 3

// Stage coordinates are relative to the settlement's ground center. All painted
// footprints already have 2:1 rims. Only project the paths of light.
export function kingdomMotion(kind: Ceremony, race: Race, t: number, stamp: Stamp) {
  function ground(light: Light, x: number, y: number, size: number, opacity: number) {
    const offset = light === 'presence' ? 0 : light === 'lava' ? .1 : groundOffset
    // Let rooftops show through the solid center of the lava pool.
    stamp(light, x, y - size * offset, size, clamp(opacity) * (light === 'lava' ? .74 : 1))
  }
  function burst(y: number, radius: number, progress: number) {
    const glow = Math.sin(Math.PI * progress)
    for (let i = 0; i < 8; i++) {
      const a = i * tau / 8 + progress * .65
      const r = ease(progress) * radius * (i % 2 ? .6 : 1)
      stamp('star', Math.cos(a) * r, y + Math.sin(a) * r * projection, 36 * glow, glow)
    }
  }
  const demons = race === 'demons'
  const gate = demons ? 'infernalGate' : 'pillar'
  const rim = demons ? 'lava' : 'presence'
  const reveal = ease(t * 3)
  const fade = clamp((1 - t) * 3)
  let radius = 174 * reveal
  if (kind === 'depart' || kind === 'teleport') {
    const scale = kind === 'depart' ? 1 - t ** 2 : reveal
    radius = 120 * scale
    ground('portal', 0, 0, 246 * scale, fade)
  } else if (kind === 'secondLife') {
    ground('presence', 0, 0, 440 * reveal, fade)
    ground('resurrection', 0, 0, 265 * reveal, fade)
    burst(-180 * ease(t * 1.4), 88, clamp(t * 1.6))
  } else if (kind === 'capital') {
    ground('presence', 0, 0, 464 * reveal, fade)
    for (const i of [-1, 0, 1]) {
      const beam = ease((t - Math.abs(i) * .14) * 4)
      ground('pillar', i * 120, Math.abs(i) * 60, (i ? 132 : 224) * beam, fade)
    }
  } else if (kind === 'ally') {
    const gap = 152 - 80 * ease(t * 2)
    ground('lava', gap, 0, 154 + 85 * reveal, fade)
    ground('presence', -gap, 0, 170 + 96 * reveal, fade)
    burst(-30, 68, clamp((t - .2) * 2))
  } else if (kind === 'convert') {
    const change = ease((t - .25) * 2)
    const old = 1 - ease(t * 2)
    radius = 174 * (old + change)
    ground(demons ? 'presence' : 'lava', 0, 0, 432 * old, 1 - change)
    ground(rim, 0, 0, 432 * change, fade)
    ground(gate, 0, 0, 204 * change, fade)
  } else {
    ground(rim, 0, 0, 454 * reveal, fade)
    if (kind === 'raise') {
      // New districts light up in succession along the four ground axes.
      for (let i = 0; i < 4; i++) {
        const a = (i - 1.5) * tau / 4
        const rise = ease((t - i * .12) * 4)
        ground(gate, Math.cos(a) * 152, Math.sin(a) * 152 * projection, 150 * rise, fade)
      }
    } else {
      ground(gate, 0, 0, 236 * reveal, fade)
      if (kind === 'autoFound') burst(-192 * (1 - reveal), 128, clamp(t * 1.6))
    }
  }

  for (let i = 0; i < 12; i++) {
    const angle = tau * (i / 12 + t * .38)
    const lift = clamp((t - .32 - i % 4 * .08) * 2)
    const size = (19 + 10 * Math.cos(i * 3 + t * tau * 3)) * fade
    stamp('star', Math.cos(angle) * radius, Math.sin(angle) * radius * projection - 80 * lift ** 2, size, fade)
  }
}
