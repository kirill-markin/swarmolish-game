import { spellTracks } from '../content/training-ids.ts'
import type { Passive, Spell } from '../progression.ts'
import { training, type Site, type UpgradeTree } from './definition.ts'

const costs = {
  wideBrush: 1, wideBrushII: 4, wideBrushIII: 10, magicalPresence: 10, magicalPresenceII: 50, vitality: 2, regeneration: 3, sappers: 2,
  magicReserve: 5, soulHarvest: 8, bloodSacrifice: 5, spellEcho: 10, phoenix: 50,
} as const satisfies Record<Passive, number>

const prerequisite: Partial<Record<Passive, Passive>> = {
  magicalPresenceII: 'magicalPresence', wideBrushII: 'wideBrush', wideBrushIII: 'wideBrushII',
}

export const army: UpgradeTree = {
  sites: (Object.keys(costs) as Passive[]).map(id => ({
    id, from: prerequisite[id] ? [prerequisite[id]] : [], reward: { kind: 'ability', id }, cost: costs[id],
  })),
}

export const kingdom: UpgradeTree = {
  sites: [
    { id: 'raiseSettlement', from: [], reward: { kind: 'ability', id: 'raiseSettlement' }, cost: 1 },
    { id: 'transfiguration', from: ['raiseSettlement'], reward: { kind: 'ability', id: 'transfiguration' }, cost: 2 },
    { id: 'teleport', from: ['raiseSettlement'], reward: { kind: 'ability', id: 'teleport' }, cost: 3 },
  ],
}

function spell(id: Spell, cost: number, parent?: Spell): Site[] {
  const site: Site = { id, cost, from: parent ? [parent] : [], reward: { kind: 'spell', id } }
  return [site, ...training(site, id, spellTracks[id])]
}

export const destruction: UpgradeTree = {
  sites: [
    ...spell('fireball', 1),
    ...spell('arrowStorm', 1, 'fireball'),
    ...spell('giantsFist', 2, 'fireball'),
    ...spell('earthquake', 5, 'giantsFist'),
    ...spell('tornado', 4, 'arrowStorm'),
    ...spell('armageddon', 48, 'arrowStorm'),
    ...spell('cataclysm', 92, 'earthquake'),
    ...spell('moonfall', 100, 'armageddon'),
  ],
}

export const support: UpgradeTree = {
  sites: [
    ...spell('healing', 1),
    ...spell('iceWall', 2, 'healing'),
    ...spell('shockWave', 1, 'healing'),
    ...spell('protectiveDome', 3, 'iceWall'),
    ...spell('resurrection', 6, 'iceWall'),
    ...spell('portal', 6, 'shockWave'),
    ...spell('timeStop', 6, 'resurrection'),
    ...spell('blackHole', 69, 'protectiveDome'),
  ],
}
