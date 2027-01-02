import { spellTracks } from '../content/training-ids.ts'
import type { Ability, Passive, Spell } from '../progression.ts'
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

type KingdomSkill = Exclude<Ability, Passive>

function skill(id: KingdomSkill, cost: number, parent?: KingdomSkill): Site {
  return { id, cost, from: parent ? [parent] : [], reward: { kind: 'ability', id } }
}

export const kingdom: UpgradeTree = {
  sites: [
    skill('raiseSettlement', 1),
    skill('teleport', 3, 'raiseSettlement'),
    skill('returnHome', 8, 'teleport'),
    skill('royalRoads', 4, 'raiseSettlement'),
    skill('greaterInfluence', 6, 'royalRoads'),
    skill('arcaneTowers', 12, 'greaterInfluence'),
    skill('borderlands', 20, 'arcaneTowers'),
    skill('omnipresence', 24, 'greaterInfluence'),
    skill('empireOfMagic', 90, 'borderlands'),
    skill('greatArchitect', 6, 'raiseSettlement'),
    skill('capital', 12, 'greatArchitect'),
    skill('metropolis', 24, 'capital'),
    skill('secondLife', 80, 'metropolis'),
    skill('prosperity', 12, 'greatArchitect'),
    skill('reconstruction', 24, 'prosperity'),
    skill('divineConquest', 70, 'prosperity'),
    skill('transfiguration', 2, 'raiseSettlement'),
    skill('instantTransfiguration', 5, 'transfiguration'),
    skill('alliance', 12, 'instantTransfiguration'),
    skill('militaryEmpire', 24, 'alliance'),
    skill('blessedLands', 36, 'militaryEmpire'),
  ],
}

function spell(id: Spell, cost: number, parent?: Spell): Site[] {
  const site: Site = { id, cost, from: parent ? [parent] : [], reward: { kind: 'spell', id } }
  const trainingCost = cost >= 40 ? 12 : cost >= 3 ? 5 : 3
  return [site, ...training(site, id, spellTracks[id], trainingCost)]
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
