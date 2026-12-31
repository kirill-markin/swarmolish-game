import { races, type Race } from '../src/content/races.ts'
import { resolveDamage } from '../src/content/matchups.ts'
import { materialFor, materialId } from '../src/content/materials.ts'
import { unitJob } from '../src/content/unit-jobs.ts'
import { unitFor, type Power } from '../src/content/units.ts'
import { reachesAir } from '../src/simulation/powers.ts'
import { trees } from '../src/upgrade-trees/index.ts'
import { stepMs } from '../src/world-core.ts'

const seconds = (ticks: number) => +(ticks * stepMs / 1000).toFixed(2) + 's'
const wall = materialFor(materialId.stone)

function action(power: Power): string {
  const { shape, trigger } = power
  if (shape === 'heal') return `Heal ${power.amount} at ${trigger}`
  const reach = shape === 'arrow' ? `${power.minRange}–${trigger}` : trigger
  const area = shape === 'forwardCircle' ? ` sweep r${power.areaRadius}` : ''
  return `${power.profile ?? shape}${area} at ${reach}`
}

const recruits = (Object.keys(races) as Race[]).flatMap(race =>
  trees[race].sites.flatMap(({ reward, from }) => reward.kind === 'unit'
    ? [{ race, spec: unitFor(race, reward.troop), from }] : []))
recruits.sort((a, b) => a.spec.unlockRank - b.spec.unlockRank || a.spec.name.localeCompare(b.spec.name))

console.log('# Summonable units')
console.log('\nBase stats before upgrades. Direct damage per hit against light troops / armored troops / an armored wall. Reach and height in world pixels, speed in pixels per second. Any listed parent opens the route.\n')
console.log('| Faction | Unit | Parent | Height | HP | Movement · speed | Action · reach · interval | Damage | Hits air | World limits | Cooldown | Tactics |')
console.log('|---|---|---|---:|---:|---|---|---|---|---|---|---|')
for (const { race, spec, from } of recruits) {
  const { name, appearance, body, movement, powers, summonLimits, spawnCooldownTicks } = spec
  const parents = from.map(id => {
    const parent = trees[race].sites.find(site => site.id === id)?.reward
    if (parent?.kind !== 'unit') throw new Error(`Missing parent ${race}/${id} for ${name}`)
    return unitFor(race, parent.troop).name
  })
  const damage = powers.map(p => p.shape === 'heal' ? '—'
    : [resolveDamage(p, 'light', {}), resolveDamage(p, 'armored', {}),
      movement.kind === 'flight' ? 0 : resolveDamage(p, { wall }, {})].join(' / '))
  const cells = [
    races[race].name, name, parents.join(' or ') || '—', appearance.height,
    body.maxHp + (body.armor ? ' armored' : ''), movement.kind + ' · ' + +(body.speed * 1000 / stepMs).toFixed(2),
    powers.map(p => action(p) + ' · ' + seconds(p.ticks)).join(', '), damage.join(', '),
    powers.some(p => reachesAir(p, movement)) ? 'Yes' : 'No',
    summonLimits?.join(' → ') ?? '∞', spawnCooldownTicks ? seconds(spawnCooldownTicks) : '—',
    unitJob(race, spec.slot),
  ]
  console.log('| ' + cells.map(cell => String(cell).replaceAll('|', '\\|')).join(' | ') + ' |')
}
