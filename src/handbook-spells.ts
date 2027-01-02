import { spellCatalog, spellStats, type Spell } from './content/spells.ts'
import type { Row } from './handbook-damage.ts'
import type { Army } from './input/hotbar-layout.ts'
import * as text from './locale/en/handbook.ts'
import * as spells from './locale/en/handbook-spells.ts'
import { learnedTraining, trainingLabel } from './progression-labels.ts'

export function spellFacts(spell: Spell, army: Army) {
  const { damage, healing, knockback, strength, radius, duration, distance, count, cooldown } = spellStats(spell, army.upgrades)
  const { tier } = spellCatalog[spell]
  const statsRows: Row[] = []
  if (damage) statsRows.push(['magic', text.damage, text.health(damage)])
  if (spell === 'healing') statsRows.push(['heal', text.healing, text.health(healing)])
  if (spell === 'shockWave') statsRows.push(['move', text.knockback, text.distance(knockback)])
  if (spell === 'protectiveDome' || spell === 'iceWall') statsRows.push(['shield', spells.shotsBlocked, text.number(strength)])
  if (count) statsRows.push(spell === 'armageddon' ? ['fire', spells.meteorsPerShower, text.number(count)]
    : ['troops', text.troopLimit, text.number(count)])
  if (distance) statsRows.push(['range', spell === 'iceWall' ? text.length : text.travel, text.distance(distance)])
  statsRows.push(['radius', text.radius, text.distance(radius), spells.radiusHint],
    ['time', text.cooldown, text.seconds(cooldown), spells.cooldownHint])
  if (duration) statsRows.push(['time', spell === 'shockWave' ? spells.stun : text.duration, text.seconds(duration)])
  const rows: Row[] = []
  if (tier === 'legendary') rows.push(['target', text.targeting, text.aimOnMap])
  rows.push(['star', text.tier, text.tiers[tier]])
  for (const id of learnedTraining(army.upgrades)) {
    const training = trainingLabel(id, army.bonuses)
    if (training.trait && training.key.startsWith(spell + '.')) rows.push(['training', training.name, training.effect])
  }
  return { statsRows, hits: spells.targets[spell], rows }
}
