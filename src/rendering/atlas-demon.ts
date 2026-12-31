import type { Location } from '../generation/campaign.ts'
import { face, outlined, type Material } from './architecture.ts'
import { horn } from './crests.ts'
import { ink, type Brush } from './masonry.ts'

export const embers = [
  { glow: '#ffac50', edge: '#e65b3b', core: '#fff2a1', lean: -1 },
  { glow: '#ff936f', edge: '#d64568', core: '#ffdc9b', lean: 1 },
] as const

export function demonSettlement(tile: Brush, kind: Location['kind'], ember: typeof embers[number]) {
  const { box, line, oval } = tile

  function facet(part: Brush, x: number, y: number, ax: number, ay: number, bx: number, by: number, material: Material) {
    const u = Math.max(Math.abs(ax), Math.abs(ay)), v = Math.max(Math.abs(bx), Math.abs(by))
    face(part, x, y, [ax, ay], [bx, by], (a, b) => (a + .5) / u + (b + .5) / v <= 1 ? material(a, b) : undefined)
  }

  function spire(x: number, y: number, w: number, d: number, h: number, lean: number) {
    const tipX = Math.round(x + w / 2 + d / 2 + lean + ember.lean), tipY = y - h
    const rightX = x + w, rightY = y + w / 6
    outlined(tile, part => {
      facet(part, tipX, tipY, x - tipX, y - tipY, rightX - tipX, rightY - tipY,
        (a, b) => b === 0 ? '#b2939e' : (a + b) % 7 === 5 ? '#645065' : '#80667a')
      facet(part, tipX, tipY, rightX - tipX, rightY - tipY, rightX + d - tipX, rightY - d - tipY,
        (a, b) => b === 0 ? '#a37b86' : (a + b) % 5 === 3 ? '#4f4057' : '#5a455d')
    })
  }

  function furnace(x: number, y: number, w: number, h: number) {
    for (let i = -w; i <= w; i++) {
      const base = y + Math.round(i / 6), top = base - h + Math.abs(i)
      box(x + i, top, 1, base - top, ink)
      if (Math.abs(i) < w) {
        box(x + i, top + 2, 1, base - top - 2, ember.edge)
        box(x + i, top + 4, 1, base - top - 4, ember.glow)
      }
    }
    box(x - 1, y - 2, 3, 2, ember.core)
  }

  function lair(x: number, y: number, w: number, h: number, lean: number) {
    spire(x, y, w, 8, h, lean)
    furnace(x + Math.floor(w / 2), y + 1, 3, 7)
    horn(tile, x + 3, y - 5, -1, 0, 7)
  }

  function eye(x: number, y: number) {
    oval(x, y, 4, 2, ink)
    box(x - 2, y, 5, 1, ember.glow)
    box(x - 1, y - 1, 3, 1, ember.edge)
    box(x, y, 1, 1, ember.core)
  }

  function portal(x: number, y: number, w: number, d: number, h: number) {
    const drop = w / 6
    outlined(tile, part => {
      face(part, x, y - h, [w, drop], [0, h], (a, b) =>
        b === 0 ? '#ad8490' : (a + b * 2) % 9 === 3 ? '#5d475c' : '#78586d')
      face(part, x + w, y + drop - h, [d, -d], [0, h], (a, b) =>
        b === 0 || a === d - 1 ? '#8a6676' : '#503d54')
      face(part, x, y - h, [w, drop], [d, -d], (a, b) => b === 0 ? '#bc918e' : '#8d687d')
    })
    line(x + 2, y - 4, x + w - 2, y - 4 + drop, '#ad4b55', 1)
    furnace(x + Math.floor(w / 2), y + Math.round(drop / 2), 5, h)
  }

  switch (kind) {
    case 'Farmstead':
      lair(-10, -2, 15, 16, -3)
      break
    case 'Village':
      lair(-9, -11, 11, 15, 2)
      lair(3, -3, 12, 15, 3)
      lair(-18, -1, 13, 13, -2)
      break
    case 'Town':
      spire(-17, -4, 23, 12, 25, -2)
      lair(5, -1, 10, 14, 1)
      furnace(-5, -2, 5, 12)
      horn(tile, 2, -16, 1, 0, 11)
      break
    case 'City':
      lair(3, -10, 11, 15, 1)
      spire(-11, -4, 14, 8, 34, -2)
      eye(-3, -19)
      lair(-21, -1, 13, 16, -2)
      lair(5, 0, 12, 19, 2)
      break
    case 'Outpost':
    case 'Castle':
      spire(-13, -8, 21, 8, 31, 0)
      portal(-16, -2, 28, 7, 13)
      spire(-22, -2, 11, 7, 23, -4)
      spire(7, 0, 10, 6, 24, 4)
      eye(-1, -23)
      break
    case 'Stronghold':
      spire(-18, -10, 11, 7, 27, -2)
      spire(4, -10, 12, 6, 31, 2)
      portal(-20, -3, 35, 6, 14)
      horn(tile, -9, -15, -1, 0, 12)
      horn(tile, 6, -13, 1, 0, 12)
      lair(-22, -1, 11, 17, -2)
      lair(9, -1, 9, 17, 1)
      break
    case 'Metropolis':
    case 'Citadel':
    case 'Fortress':
      spire(-18, -11, 10, 7, 25, -3)
      spire(6, -12, 11, 7, 26, 3)
      spire(-12, -6, 24, 9, 35, 0)
      horn(tile, -5, -24, -1, 0, 15)
      horn(tile, 6, -22, 1, 0, 15)
      portal(-21, -3, 36, 6, 16)
      spire(-24, -1, 12, 6, 22, -3)
      spire(10, 0, 10, 5, 25, 3)
      eye(1, -25)
      if (kind !== 'Fortress') {
        eye(-12, -28)
        eye(15, -28)
      }
      box(-16, -11, 2, 4, ember.glow)
      box(15, -12, 2, 4, ember.glow)
      break
  }
}
