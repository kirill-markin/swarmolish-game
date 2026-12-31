import { spellCatalog, spellStats, type Spell } from './content/spells.ts'
import { spellTracks, unitTracks } from './content/training-ids.ts'
import { unitCatalogs, type UnitDefinition } from './content/units.ts'
import { trainUnit, type Ability, type Ranks, type Upgrade } from './progression.ts'
import { stepMs } from './world-core.ts'

export { spellCatalog as spells }

export const abilityLabels = {
  wideBrush: { name: 'Wide Brush', effect: 'Draw three rows of troops in one stroke.' },
  magicalPresence: { name: 'Magical Presence', effect: 'Extend summoning and army range by 50%.' },
  vitality: { name: 'Vitality', effect: 'Double the wizard’s maximum health.' },
  regeneration: { name: 'Regeneration', effect: 'The wizard recovers twice as fast outside combat.' },
  sappers: { name: 'Sappers', effect: 'Breaking a wall brings down adjacent sections on the same straight run.' },
  magicReserve: { name: 'Magic Reserve', effect: 'Store two charges of each common spell.' },
  soulHarvest: { name: 'Soul Harvest', effect: 'Each enemy death removes 0.1 s from spell cooldowns, up to 2 s every 5 s.' },
  bloodSacrifice: { name: 'Blood Sacrifice', effect: 'Every ten fallen summons restore 1 wizard HP, up to 4 HP every 5 s.' },
  spellEcho: { name: 'Spell Echo', effect: 'Common spells repeat once at reduced power.' },
  phoenix: { name: 'Phoenix', effect: 'Once per campaign, a lethal hit restores all wizard HP and burns nearby enemies.' },
} satisfies Record<Ability, { name: string, effect: string }>

type TrainingLabel = Readonly<{
  key: string, owner: string, name: string, effect: string, value: (n: number) => string, step: number, trait: boolean
}>

const traits = {
  torches: ['Torches', 'Ignite wooden buildings with melee hits.'],
  lastStand: ['Last Stand', 'Survive one lethal hit.'],
  fireArrows: ['Fire Arrows', 'Set wooden buildings alight.'],
  skyHunter: ['Sky Hunter', 'Deal double damage to fliers.'],
  secondAlly: ['Paired Care', 'Heal a second ally in range.'],
  deathPulse: ['Parting Light', 'Heal nearby allies on death.'],
  knockback: ['Trample', 'Knock light troops aside during a charge.'],
  pierce: ['Running Lance', 'Pierce several enemies in line during a charge.'],
  roof: ['Covered Ram', 'Take half damage from incoming arrows.'],
  silence: ['Silence', 'Briefly stop a struck tower or castle from firing.'],
  fragments: ['Stone Fragments', 'Shards deal 35% of the shot’s damage to nearby buildings.'],
  burningShots: ['Burning Shot', 'Ignite wooden buildings near the impact.'],
  wings: ['Wings of Light', 'Extend the radius of protection from 84 to 130 px.'],
  cleave: ['Long Blade', 'Extend the line of Heaven’s Judgment from 166 to 218 px.'],
  sacredGround: ['Sacred Ground', 'Keep healing allies in the sword’s wake for longer.'],
  blind: ['Radiance', 'Briefly blind nearby enemies on landing.'],
  pillar: ['Final Judgment', 'Strike enemies with a pillar of light on death.'],
  backstab: ['Backstab', 'Deal double damage to troops from behind.'],
  spines: ['Barbed Fan', 'Add two spines to each volley.'],
  poison: ['Venom', 'Poison living targets, dealing damage over time.'],
  sprint: ['Blood Scent', 'Move 50% faster in pursuit of wounded prey.'],
  execute: ['Execution', 'Deal triple damage to enemies below 25% health.'],
  interrupt: ['Interrupt', 'Interrupt the enemy’s attack windup.'],
  sweep: ['Heavy Swing', 'Hit enemies next to the primary target.'],
  firstHit: ['Diving Strike', 'Deal double damage on the first hit after landing.'],
  abduction: ['Abduction', 'Lift a light ground troop and drop it for 18 damage.'],
  ignite: ['Firebomb', 'Ignite wood around the explosion.'],
  stone: ['Stonebreaker', 'Deal double damage on direct hits to stone walls and gates.'],
  swallow: ['Bottomless Bite', 'Swallow up to three small troops in one bite.'],
  feast: ['Feast', 'Recover 30 HP for each enemy digested.'],
  hellfire: ['Hellfire', 'Widen and lengthen the cone of fire.'],
  burningGround: ['Burning Ground', 'Leave burning ground in the wake of Hellfire.'],
  bloodHarvest: ['Blood Harvest', 'Extend the reach of healing from enemy deaths.'],
  fissures: ['Fissures', 'Open flaming cracks during Earthquake.'],
  gates: ['Infernal Gates', 'Open temporary gates that release Imps after mass enemy deaths.'],
} as const

const trainedStats = {
  damage: ['Damage', ({ powers: [p] }) => (p.shape === 'heal' ? 0 : p.damage) + ' HP'],
  health: ['Maximum health', spec => spec.body.maxHp + ' HP'],
  range: ['Reach', spec => spec.powers[0].trigger + ' px'],
  firingRate: ['Reload time', spec => (spec.powers[0].ticks * stepMs / 1000).toFixed(2) + ' s'],
  healing: ['Healing', ({ powers: [p] }) => (p.shape === 'heal' ? p.amount : 0) + ' HP'],
  speed: ['Speed', spec => (spec.body.speed * 1000 / stepMs).toFixed(1) + ' px/s'],
} satisfies Record<string, [string, (spec: UnitDefinition) => string]>

const bonuses = {
  woodDamage: ['Damage to wood', n => '+' + n + ' HP'],
  shieldDurability: ['Frontal arrow block', n => 50 + 10 * n + '%'],
  coverWidth: ['Cover width', n => 7 + 2 * n + ' px'],
  chargeDamage: ['Charge damage', n => '+' + 15 * n + '%'],
  breachDamage: ['Damage to gates and walls', n => '+' + 15 * n + '%'],
  armorDamage: ['Damage to armor', n => '+' + 15 * n + '%'],
  exposure: ['Exposure', n => ((36 + 6 * n) * stepMs / 1000).toFixed(1) + ' s'],
  blastRadius: ['Blast radius', n => 25 + 5 * n + ' px'],
  capacity: ['Stomach capacity', n => 3 + n + ' troops'],
  digestion: ['Digestion time', n => ((120 - 15 * n) * stepMs / 1000).toFixed(1) + ' s'],
} satisfies Record<string, [string, (n: number) => string]>

const spellStatsLabels = {
  damage: ['Damage', ' HP'], healing: ['Healing', ' HP'], radius: ['Radius', ' px'],
  cooldown: ['Cooldown', ' s'], knockback: ['Knockback', ' px'], density: ['Arrow density', ''],
  length: ['Length', ' px'], strength: ['Strength', ''], duration: ['Duration', ' s'],
  distance: ['Travel distance', ' px'], count: ['Targets', ''],
} as const

function trainingLabels(): Readonly<Record<Upgrade, TrainingLabel>> {
  const result: Record<Upgrade, TrainingLabel> = {}
  function add(owner: string, key: string, count: number, name: string, value: (n: number) => string, trait?: string) {
    for (let step = 1; step <= count; step++) {
      const effect = trait ?? `${owner} · ${value(step - 1)} → ${value(step)}`
      result[`${key}.${step}`] = { key, owner, name, effect, value, step, trait: !!trait }
    }
  }

  for (const { order, race } of Object.values(unitCatalogs)) {
    for (const spec of order) {
      const { name: owner, art, summonLimits } = spec
      const prefix = `${race}.${art}.`
      if (summonLimits && summonLimits.length > 1) {
        add(owner, prefix + 'limit', summonLimits.length - 1, 'World limit', n => String(summonLimits[n]))
      }
      for (const [stat, count] of Object.entries(unitTracks[race][art])) {
        if (count === 1) {
          const [name, effect] = traits[stat as keyof typeof traits]
          add(owner, prefix + stat, count, name, () => 'Learned', effect)
          continue
        }
        if (Object.hasOwn(trainedStats, stat)) {
          const [name, display] = trainedStats[stat as keyof typeof trainedStats]
          add(owner, prefix + stat, count, name, n => display(trainUnit(spec, { [prefix + stat]: n })))
          continue
        }
        const [name, display] = bonuses[stat as keyof typeof bonuses]
        add(owner, prefix + stat, count, name, display)
      }
    }
  }
  for (const spell of Object.keys(spellTracks) as Spell[]) {
    const owner = spellCatalog[spell].name
    for (const [stat, count] of Object.entries(spellTracks[spell])) {
      const key = spell + '.' + stat
      if (count === 1) {
        const [name, effect] = stat === 'split' ? ['Split', 'Burst into three smaller fireballs on impact.']
          : ['Burning Ground', 'Leave a burning patch at the impact point.']
        add(owner, key, count, name, () => 'Learned', effect)
        continue
      }
      const id = stat as keyof typeof spellStatsLabels
      const [name, suffix] = spellStatsLabels[id]
      const title = id === 'count' ? spell === 'armageddon' ? 'Meteors' : 'Raised troops' : name
      const field = id === 'length' ? 'distance' : id
      add(owner, key, count, title, n => spellStats(spell, { [key]: n })[field] + suffix)
    }
  }
  return result
}

export const upgrades = trainingLabels()

export function learnedTraining(ranks: Ranks): Upgrade[] {
  return Object.entries(ranks).flatMap(([key, n]) => n ? [`${key}.${n}` as Upgrade] : [])
}
