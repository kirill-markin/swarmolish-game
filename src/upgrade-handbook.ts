import { lastBlast } from './content/battle-rules.ts'
import { races, type Race } from './content/races.ts'
import { unitJob } from './content/unit-jobs.ts'
import { armyUnit, unit, unitFor, type UnitSlot } from './content/units.ts'
import { handbookEmblem } from './emblems.ts'
import { contextualDamageRows, recallCard, renderCard, unitFigure, unitRows } from './handbook.ts'
import type { Row } from './handbook-damage.ts'
import {
  armyFor, cooldown, duration, plans, trainUnit,
  type Ability, type Rewards, type Spell, type TreeNode, type Upgrade,
} from './progression.ts'
import { abilityLabels, spells, upgrades } from './progression-labels.ts'
import type { recallSkills } from './recall.ts'

const lessons = {
  lastBlast: [unit.infantry, 'Send infantry into a tight group on the ground. Recalling your own troops won’t trigger the blast.'],
  shieldWall: [unit.infantryVeteran, 'Lead with infantry to absorb the first volley. Each soldier gets one rescue, even if several arrows arrive together.'],
  fireArrows: [unit.archer, 'Spread shots across wooden buildings. Another hit refreshes the burn, so a single archer can keep a fire going.'],
  multishot: [unit.archerVeteran, 'Draw archers where two targets are in range. A lone enemy still takes only one shot.'],
  sappers: [unit.engineer, 'Break the middle of a straight wall to open a wider gap. The collapse stops at corners.'],
  deadeye: [unit.archerElite, 'Use archers to clear defenders before sending in the demolition crew. The bonus doesn’t apply to buildings.'],
  siegecraft: [unit.engineer, 'Pair this with siege troops against stone and armor. The bonus only boosts hits that already damage the building.'],
  reserves: [unit.worker, 'Hold the brush in open ground. New lines form on both sides of the cursor. Moving the brush resets the spread.'],
  swords: [unit.infantry, 'Draw infantry where they can stay in reach. Faster swings pay off in a prolonged fight.'],
  shields: [unit.infantryVeteran, 'Send infantry ahead of fragile allies. The whole infantry line shares the block meter.'],
  volley: [unit.archer, 'Keep a front line between archers and their targets so they spend more time shooting and less time backing away.'],
  longbows: [unit.archerVeteran, 'Draw the firing line farther from buildings. Archers still have to move closer to shoot defenders.'],
  march: [unit.fast, 'Reinforce a distant fight sooner. Watch for fast troops pulling ahead of their support.'],
  haste: [unit.flier, 'Cast as reinforcements start crossing open ground. Attack speed stays the same.'],
  aegis: [unit.greatswordElite, 'Cast just before a volley lands to protect the whole army through the impact.'],
  fury: [unit.greatswordElite, 'Wait for your troops to reach their targets. A blow already winding up gets the bonus if it lands during Fury.'],
} as const satisfies Record<Ability | Upgrade | Spell, readonly [UnitSlot, string]>

const dialog = document.querySelector<HTMLDialogElement>('#handbook')!
const entry = document.querySelector<HTMLElement>('#handbook-entry')!

function showEntry() {
  dialog.querySelector('#handbook-status')!.textContent = ''
  dialog.showModal()
  entry.scrollTop = 0
}

export function openRecall(tool: keyof typeof recallSkills) {
  renderCard(entry, recallCard(tool))
  showEntry()
}

export function openUpgrade(primary: Race, purchased: Rewards, { reward, rank, limit }: TreeNode, status: string) {
  const rows: Row[] = []
  const art = document.createElement('div')
  art.className = 'upgrade-art'
  art.ariaHidden = 'true'
  if (reward.kind === 'unit') {
    const { race, slot: id } = armyUnit(primary, reward.troop)
    const base = unitFor(race, id)
    const army = armyFor(plans[primary], purchased)
    const troop = { race, id, side: 'player', stats: trainUnit(base, army.upgrades) } as const
    art.append(unitFigure(race, id))
    rows.push(['World limit by rank', base.summonLimits?.join(' → ') ?? 'Unlimited'])
    if (base.summonLimits && rank) rows.push(['Current limit', String(base.summonLimits[rank - 1])])
    rows.push(...unitRows(troop), ...contextualDamageRows(troop, { army }))
    renderCard(entry, { name: base.name, category: `${races[race].name} · ${status}`, description: unitJob(race, id), rows })
  } else {
    const [example, tip] = lessons[reward.id]
    art.append(unitFigure(primary, example))
    art.insertAdjacentHTML('beforeend', handbookEmblem(reward.id))
    const { name, effect } = reward.kind === 'spell' ? spells[reward.id]
      : reward.kind === 'ability' ? abilityLabels[reward.id] : upgrades[reward.id]
    if (reward.kind === 'training') {
      const { value } = upgrades[reward.id]
      rows.push([`Rank ${rank}/${limit}`, value(rank)])
      if (rank < limit) rows.push(['Next rank', value(rank + 1)])
    } else if (reward.kind === 'spell') {
      rows.push(['Duration', `${duration} s`], ['Cooldown from cast', `${cooldown} s`])
    } else if (reward.id === 'lastBlast') {
      rows.push(['Blast damage', `${lastBlast.damage} HP`], ['Radius', `${lastBlast.radius} px`])
    }
    rows.push(['Tactics', tip])
    const kind = reward.kind === 'ability' ? 'Passive ability' : reward.kind
    renderCard(entry, { name, category: `Army · ${kind} · ${status}`, description: effect, rows })
  }
  entry.prepend(art)
  showEntry()
}
