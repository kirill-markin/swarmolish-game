import { track } from './analytics.ts'
import * as text from './locale/en/upgrades.ts'
import { raceName, unitName, spellText } from './locale/en/content.ts'
import type { Race } from './content/races.ts'
import { unitJob } from './content/unit-jobs.ts'
import { armyUnit, unitFor } from './content/units.ts'
import { emblem } from './emblems.ts'
import { contextualDamageRows, recallCard, renderCard, spellRows, unitFigure, unitRows } from './handbook.ts'
import type { Row } from './handbook-damage.ts'
import { armyFor, plans, trainUnit, type Rewards, type TreeNode } from './progression.ts'
import { abilityLabels, upgrades } from './progression-labels.ts'
import type { recallSkills } from './recall.ts'

const dialog = document.querySelector<HTMLDialogElement>('#handbook')!
const entry = document.querySelector<HTMLElement>('#handbook-entry')!

function showEntry() {
  dialog.querySelector('#handbook-status')!.textContent = ''
  dialog.showModal()
  track('menu_opened', { menu: 'handbook' })
  entry.scrollTop = 0
}

export function openRecall(tool: keyof typeof recallSkills) {
  renderCard(entry, recallCard(tool))
  showEntry()
}

export function openUpgrade(primary: Race, purchased: Rewards, { reward, cost }: TreeNode, status: string) {
  const army = armyFor(plans[primary], purchased)
  const rows: Row[] = [[text.cost, text.price(cost)]]
  const art = document.createElement('div')
  art.className = 'upgrade-art'
  art.ariaHidden = 'true'
  if (reward.kind === 'unit') {
    const { race, slot: id } = armyUnit(primary, reward.troop)
    const base = unitFor(race, id)
    const troop = { race, id, side: 'player', stats: trainUnit(base, army.upgrades) } as const
    art.append(unitFigure(race, id))
    rows.push([text.limitByRank, base.summonLimits?.join(' → ') ?? text.unlimited])
    const rank = army.unitRanks[reward.troop]
    if (base.summonLimits && rank) rows.push([text.currentLimit, String(base.summonLimits[rank - 1])])
    rows.push(...unitRows(troop), ...contextualDamageRows(troop, { army }))
    renderCard(entry, { name: unitName(base), category: text.withDetail(raceName(race), status), description: unitJob(race, id), rows })
  } else {
    art.insertAdjacentHTML('beforeend', emblem(reward.id))
    const { name, effect } = reward.kind === 'spell' ? spellText(reward.id)
      : reward.kind === 'ability' ? abilityLabels[reward.id] : upgrades[reward.id]
    let category: string
    if (reward.kind === 'training') {
      const { owner, value, step, trait } = upgrades[reward.id]
      category = owner
      if (!trait) rows.push([text.trainingStep, String(step)], [text.afterTraining, value(step)])
    } else if (reward.kind === 'spell') {
      category = text.spell
      rows.push(...spellRows(reward.id, army))
    } else {
      category = text.passive
      rows.push([text.activation, text.automatic])
    }
    renderCard(entry, { name, category: text.withDetail(category, status), description: effect, rows })
  }
  entry.prepend(art)
  showEntry()
}
