import * as text from './locale/en/upgrades.ts'
import { spellText, unitName } from './locale/en/content.ts'
import { spellStats, type Spell } from './content/spells.ts'
import { spellTracks, unitTracks } from './content/training-ids.ts'
import { unitCatalogs, type UnitDefinition } from './content/units.ts'
import { summonLimit, trainUnit, type Bonuses, type Ranks, type Upgrade } from './progression.ts'
import { stepMs } from './world-core.ts'

export { abilityLabels } from './locale/en/upgrades.ts'

type TrainingLabel = Readonly<{
  key: string, owner: string, name: string, effect: string, value: (n: number, bonuses?: Bonuses) => string, step: number, trait: boolean
}>

const trainedStats = {
  damage: ({ powers: [p] }) => text.hp(p.shape === 'heal' ? 0 : p.damage),
  health: spec => text.hp(spec.body.maxHp),
  range: spec => text.pixels(spec.powers[0].trigger),
  firingRate: spec => text.seconds((spec.powers[0].ticks * stepMs / 1000).toFixed(2)),
  healing: ({ powers: [p] }) => text.hp(p.shape === 'heal' ? p.amount : 0),
  speed: spec => text.speed((spec.body.speed * 1000 / stepMs).toFixed(1)),
} satisfies Record<string, (spec: UnitDefinition) => string>

const bonuses = {
  woodDamage: n => text.extraHp(n),
  shieldDurability: n => text.percent(50 + 10 * n),
  coverWidth: n => text.pixels(7 + 2 * n),
  chargeDamage: n => text.extraPercent(15 * n),
  breachDamage: n => text.extraPercent(15 * n),
  armorDamage: n => text.extraPercent(15 * n),
  exposure: n => text.seconds(((36 + 6 * n) * stepMs / 1000).toFixed(1)),
  blastRadius: n => text.pixels(25 + 5 * n),
  capacity: n => text.troops(3 + n),
  digestion: n => text.seconds(((120 - 15 * n) * stepMs / 1000).toFixed(1)),
} satisfies Record<string, (n: number) => string>

function trainingLabels(): Readonly<Record<Upgrade, TrainingLabel>> {
  const result: Record<Upgrade, TrainingLabel> = {}
  function add(owner: string, key: string, count: number, name: string, value: TrainingLabel['value'], trait?: string) {
    for (let step = 1; step <= count; step++) {
      const effect = trait ?? text.improvement(owner, value(step - 1), value(step))
      result[`${key}.${step}`] = { key, owner, name, effect, value, step, trait: !!trait }
    }
  }

  for (const { order, race } of Object.values(unitCatalogs)) {
    for (const spec of order) {
      const owner = unitName(spec)
      const { art, summonLimits } = spec
      const prefix = `${race}.${art}.`
      if (summonLimits && summonLimits.length > 1) {
        add(owner, prefix + 'limit', summonLimits.length - 1, text.worldLimit, (n, bonus) => String(summonLimit(spec, n + 1, bonus)))
      }
      for (const [stat, count] of Object.entries(unitTracks[race][art])) {
        if (count === 1) {
          const [name, effect] = text.traits[stat as keyof typeof text.traits]
          add(owner, prefix + stat, count, name, () => text.learned, effect)
          continue
        }
        if (Object.hasOwn(trainedStats, stat)) {
          const id = stat as keyof typeof trainedStats
          add(owner, prefix + stat, count, text.statNames[id], (n, bonus) => trainedStats[id](trainUnit(spec, { [prefix + stat]: n }, bonus)))
          continue
        }
        const id = stat as keyof typeof bonuses
        add(owner, prefix + stat, count, text.statNames[id], bonuses[id])
      }
    }
  }
  for (const spell of Object.keys(spellTracks) as Spell[]) {
    const owner = spellText(spell).name
    for (const [stat, count] of Object.entries(spellTracks[spell])) {
      const key = spell + '.' + stat
      if (count === 1) {
        const [name, effect] = stat === 'split' ? text.split : text.burningGround
        add(owner, key, count, name, () => text.learned, effect)
        continue
      }
      const id = stat as keyof typeof text.spellStatsLabels
      const [name, suffix] = text.spellStatsLabels[id]
      const title = id === 'count' ? spell === 'armageddon' ? text.meteors : text.raisedTroops : name
      const field = id === 'length' ? 'distance' : id
      add(owner, key, count, title, n => spellStats(spell, { [key]: n })[field] + suffix)
    }
  }
  return result
}

export const upgrades = trainingLabels()

export function trainingLabel(id: Upgrade, bonuses: Bonuses | undefined): TrainingLabel {
  const label = upgrades[id]
  if (!bonuses || !/\.(health|limit)$/.test(label.key)) return label
  const value = (n: number) => label.value(n, bonuses)
  return { ...label, value, effect: text.improvement(label.owner, value(label.step - 1), value(label.step)) }
}

export function learnedTraining(ranks: Ranks): Upgrade[] {
  return Object.entries(ranks).flatMap(([key, n]) => n ? [`${key}.${n}` as Upgrade] : [])
}
