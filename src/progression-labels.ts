import * as text from './locale/en/upgrades.ts'
import { spellText, unitName } from './locale/en/content.ts'
import { spellStats, type Spell } from './content/spells.ts'
import { spellTracks, unitTracks } from './content/training-ids.ts'
import { armyUnitFor, unitCatalogs, type UnitDefinition } from './content/units.ts'
import { summonLimit, trainUnit, type Bonuses, type Ranks, type Reward, type Upgrade } from './progression.ts'

export { abilityLabels } from './locale/en/upgrades.ts'

type TrainingLabel = Readonly<{
  key: string, owner: string, name: string, effect: string, value: (n: number, bonuses?: Bonuses) => string,
  step: number, ranked: boolean, trait: boolean
}>

const trainedStats = {
  damage: ({ powers: [p] }) => text.hp(p.shape === 'heal' ? 0 : p.damage),
  health: spec => text.hp(spec.body.maxHp),
  range: spec => text.pixels(spec.powers[0].trigger),
  healing: ({ powers: [p] }) => text.hp(p.shape === 'heal' ? p.amount : 0),
} satisfies Record<string, (spec: UnitDefinition) => string>

function trainingLabels(): Readonly<Record<Upgrade, TrainingLabel>> {
  const result: Record<Upgrade, TrainingLabel> = {}
  function add(owner: string, key: string, count: number, name: string, value: TrainingLabel['value'], trait?: string) {
    for (let step = 1; step <= count; step++) {
      const effect = trait ?? text.improvement(owner, value(step - 1), value(step))
      result[`${key}.${step}`] = { key, owner, name, effect, value, step, ranked: count > 1, trait: !!trait }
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
        if (Object.hasOwn(trainedStats, stat)) {
          const id = stat as keyof typeof trainedStats
          add(owner, prefix + stat, count, text.statNames[id], (n, bonus) => trainedStats[id](trainUnit(spec, { [prefix + stat]: n }, bonus)))
        } else {
          const [name, effect] = text.traits[stat as keyof typeof text.traits]
          add(owner, prefix + stat, count, name, () => text.learned, effect)
        }
      }
    }
  }
  for (const spell of Object.keys(spellTracks) as Spell[]) {
    const owner = spellText(spell).name
    for (const [stat, count] of Object.entries(spellTracks[spell])) {
      const key = spell + '.' + stat
      if (text.spellTraits[key]) {
        const [name, effect] = text.spellTraits[key]
        add(owner, key, count, name, () => text.learned, effect)
        continue
      }
      const id = stat as keyof typeof text.spellStatsLabels
      const [name, suffix] = text.spellStatsLabels[id]
      const field = id === 'length' ? 'distance' : id
      add(owner, key, count, name, n => spellStats(spell, { [key]: n })[field] + suffix)
    }
  }
  return result
}

export const upgrades = trainingLabels()

export function upgradeGoalLabel(reward: Reward): string {
  if (reward.kind === 'unit') return unitName(armyUnitFor(reward.troop))
  if (reward.kind === 'spell') return spellText(reward.id).name
  if (reward.kind === 'ability') return text.abilityLabels[reward.id].name
  const { owner, name, ranked, step } = upgrades[reward.id]
  return text.withDetail(owner, ranked ? text.rank(name, step) : name)
}

export function trainingLabel(id: Upgrade, bonuses: Bonuses | undefined): TrainingLabel {
  const label = upgrades[id]
  if (!bonuses || !/\.[^.]+\.(health|limit|damage|healing)$/.test(label.key)) return label
  const value = (n: number) => label.value(n, bonuses)
  return { ...label, value, effect: text.improvement(label.owner, value(label.step - 1), value(label.step)) }
}

export function learnedTraining(ranks: Ranks): Upgrade[] {
  return Object.entries(ranks).flatMap(([key, n]) => n ? [`${key}.${n}` as Upgrade] : [])
}
