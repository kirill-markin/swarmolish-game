import { races } from '../src/content/races.ts'
import { role, type CombatRole } from '../src/content/combat-roles.ts'
import { armor } from '../src/content/armor.ts'
import { resolveDamage } from '../src/content/matchups.ts'
import { materialFor, materialId } from '../src/content/materials.ts'
import { unitJob } from '../src/content/unit-jobs.ts'
import { unitCatalogs, unitFor, type Power } from '../src/content/units.ts'
import { reachesAir } from '../src/simulation/powers.ts'
import { stepMs } from '../src/world-core.ts'

const seconds = (ticks: number) => +(ticks * stepMs / 1000).toFixed(2) + 's'
const wood = materialFor(materialId.wood)
const stone = materialFor(materialId.stone)

function action(power: Power, kind?: CombatRole): string {
  const { shape, trigger } = power
  if (shape === 'heal') return `Heal ${power.amount} at ${trigger}`
  if (kind === role.judge) return `Sword line at ${trigger}`
  if (kind === role.lord) return `Sustained fire cone at ${trigger}`
  if (kind === role.demolition) return `Explosion at ${trigger}`
  const reach = shape === 'arrow' ? `${power.minRange}–${trigger}` : trigger
  const area = shape === 'forwardCircle' ? ` sweep r${power.areaRadius}` : ''
  return `${power.profile ?? shape}${area} at ${reach}`
}

const recruits = Object.values(unitCatalogs).flatMap(catalog => catalog.order)
recruits.sort((a, b) => a.unlockRank - b.unlockRank || a.name.localeCompare(b.name))

console.log('# Summonable units')
console.log('\nBase stats before upgrades. Primary damage per target against unarmored troops / armored troops / wood buildings / wood gates / wood walls / stone buildings / stone walls. The fire cone counts all pulses. Reach and height in world pixels, speed in pixels per second.\n')
console.log('| Faction | Unit | Parent | Height | HP · armor | Movement · speed | Action · reach · interval · penetration | Damage | Hits air | World limits | Cooldown | Tactics |')
console.log('|---|---|---|---:|---:|---|---|---|---|---|---|---|')
for (const spec of recruits) {
  const { race, name, appearance, body, movement, powers, summonLimits, spawnCooldownTicks, deathCooldownTicks } = spec
  const parent = spec.requires === null ? '—' : unitFor(race, spec.requires).name
  const damage = powers.map(p => p.shape === 'heal' ? '—'
    : [armor.unarmored, armor.armored, { material: wood, armor: 0 }, { wall: wood, armor: armor.gate },
      { wall: wood, armor: armor.wall }, { material: stone, armor: 0 }, { wall: stone, armor: armor.wall }]
      .map(target => resolveDamage(p, target)).join(' / '))
  const cells = [
    races[race].name, name, parent, appearance.height,
    body.maxHp + ' · ' + body.armor, movement.kind + ' · ' + +(body.speed * 1000 / stepMs).toFixed(2),
    powers.map(p => action(p, spec.combatRole) + ' · ' + seconds(p.ticks) + (p.shape === 'heal' ? '' : ' · ' + p.penetration)).join(', '), damage.join(', '),
    powers.some(p => reachesAir(p, movement)) ? 'Yes' : 'No',
    summonLimits?.join(' → ') ?? '∞',
    deathCooldownTicks ? seconds(deathCooldownTicks) + ' per death' : spawnCooldownTicks ? seconds(spawnCooldownTicks) : '—',
    unitJob(race, spec.slot),
  ]
  console.log('| ' + cells.map(cell => String(cell).replaceAll('|', '\\|')).join(' | ') + ' |')
}
