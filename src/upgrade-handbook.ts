import { track } from './analytics.ts'
import * as text from './locale/en/upgrades.ts'
import { raceName, unitName, spellText } from './locale/en/content.ts'
import { unitJob } from './content/unit-jobs.ts'
import { armyUnit, unitFor } from './content/units.ts'
import { emblem } from './emblems.ts'
import { contextualDamageRows, recallCard, renderCard, spellRows, unitFigure, unitRows } from './handbook.ts'
import type { Row } from './handbook-damage.ts'
import type { Town } from './kingdom.ts'
import { armyFor, isKingdomMagic, trainedLimits, trainUnit, type Rewards, type TreeNode } from './progression.ts'
import { abilityLabels, trainingLabel } from './progression-labels.ts'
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

export function openPreview(id: keyof typeof text.futureSkills) {
  const { name, effect } = text.futureSkills[id]
  const category = text.withDetail(text.sectorNames.kingdom, text.comingSoon)
  renderCard(entry, { name, category, description: effect, icon: emblem('future'), rows: [] })
  showEntry()
}

export function openUpgrade(purchased: Rewards, { reward, cost }: TreeNode, status: string, towns?: readonly Town[]) {
  const army = armyFor(purchased, towns)
  const rows: Row[] = [[text.cost, text.price(cost)]]
  const art = document.createElement('div')
  art.className = 'upgrade-art'
  art.ariaHidden = 'true'
  if (reward.kind === 'unit') {
    const { race, slot: id } = armyUnit(reward.troop)
    const base = unitFor(race, id)
    const troop = { race, id, side: 'player', stats: trainUnit(base, army.upgrades, army.bonuses) } as const
    art.append(unitFigure(race, id))
    const limits = trainedLimits(base, army.bonuses)
    rows.push([text.limitByRank, limits?.join(' → ') ?? text.unlimited])
    const rank = army.unitRanks[reward.troop]
    if (limits && rank) rows.push([text.currentLimit, String(limits[rank - 1])])
    rows.push(...unitRows(troop), ...contextualDamageRows(troop, { army }))
    renderCard(entry, { name: unitName(base), category: text.withDetail(raceName(race), status), description: unitJob(race, id), rows })
  } else {
    art.insertAdjacentHTML('beforeend', emblem(reward.id))
    const details = reward.kind === 'spell' ? spellText(reward.id)
      : reward.kind === 'ability' ? abilityLabels[reward.id] : trainingLabel(reward.id, army.bonuses)
    let category: string
    if ('owner' in details) {
      const { owner, value, step, ranked, trait } = details
      category = owner
      if (ranked) rows.push([text.trainingStep, String(step)])
      if (!trait) rows.push([text.afterTraining, value(step)])
    } else if (reward.kind === 'spell') {
      category = text.spell
      rows.push(...spellRows(reward.id, army))
    } else if (reward.kind === 'ability' && isKingdomMagic(reward.id)) {
      category = text.sectorNames.kingdom
      const manual = ['raiseSettlement', 'transfiguration', 'teleport', 'returnHome', 'capital', 'alliance', 'divineConquest']
      rows.push([text.activation, manual.includes(reward.id) ? text.kingdomActivation : text.automatic])
    } else {
      category = text.passive
      rows.push([text.activation, text.automatic])
    }
    renderCard(entry, { name: details.name, category: text.withDetail(category, status), description: details.effect, rows })
  }
  entry.prepend(art)
  showEntry()
}
