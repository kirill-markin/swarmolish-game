import { isKingdomCast } from './input/hotbar-layout.ts'
import { track } from './analytics.ts'
import * as text from './locale/en/upgrades.ts'
import { raceName, unitName, spellText } from './locale/en/content.ts'
import { unitJob } from './content/unit-jobs.ts'
import { armyUnit, unitFor } from './content/units.ts'
import { emblem } from './emblems.ts'
import { wizardActionCard } from './handbook.ts'
import { renderCard } from './handbook-card.ts'
import { renderFieldCard } from './handbook-links.ts'
import { spellFacts } from './handbook-spells.ts'
import { unitFacts } from './handbook-units.ts'
import type { Row } from './handbook-damage.ts'
import type { Town } from './kingdom.ts'
import { armyFor, isKingdomMagic, trainedLimits, trainUnit, type Rewards, type TreeNode } from './progression.ts'
import { abilityLabels, trainingLabel } from './progression-labels.ts'
import type { WizardAction } from './wizard-actions.ts'

const dialog = document.querySelector<HTMLDialogElement>('#handbook')!
const entry = document.querySelector<HTMLElement>('#handbook-entry')!

function showEntry() {
  dialog.querySelector('#handbook-status')!.textContent = ''
  dialog.showModal()
  track('menu_opened', { menu: 'handbook' })
}

export function openWizardAction(tool: WizardAction, army: ReturnType<typeof armyFor>) {
  renderFieldCard(entry, wizardActionCard(tool), army)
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
  const rows: Row[] = [['cost', text.cost, text.price(cost)]]
  if (reward.kind === 'unit') {
    const { race, slot: id } = armyUnit(reward.troop)
    const base = unitFor(race, id)
    const troop = { race, id, side: 'player', stats: trainUnit(base, army.upgrades, army.bonuses) } as const
    const sheet = unitFacts(troop, army.upgrades)
    const limits = trainedLimits(base, army.bonuses)
    rows.push(['troops', text.limitByRank, limits?.join(' → ') ?? text.unlimited])
    const rank = army.unitRanks[reward.troop]
    if (limits && rank) rows.push(['troops', text.currentLimit, String(limits[rank - 1])])
    renderFieldCard(entry, { name: unitName(base), category: text.withDetail(raceName(race), status), description: unitJob(race, id),
      figure: troop, priority: rows, ...sheet }, army)
  } else if (reward.kind === 'spell') {
    const { name, effect } = spellText(reward.id)
    renderFieldCard(entry, { page: `spell:${reward.id}`, name, category: text.withDetail(text.spell, status), description: effect, icon: emblem(reward.id),
      priority: rows, ...spellFacts(reward.id, army) }, army)
  } else {
    const details = reward.kind === 'ability' ? abilityLabels[reward.id] : trainingLabel(reward.id, army.bonuses)
    let category: string
    if ('owner' in details) {
      const { owner, value, step, ranked, trait } = details
      category = owner
      if (ranked) rows.push(['training', text.trainingStep, String(step)])
      if (!trait) rows.push(['training', text.afterTraining, value(step)])
    } else if (reward.kind === 'ability' && isKingdomMagic(reward.id)) {
      category = text.sectorNames.kingdom
      rows.push(['magic', text.activation, isKingdomCast(reward.id) ? text.kingdomActivation : text.automatic])
    } else {
      category = text.passive
      rows.push(['magic', text.activation, text.automatic])
    }
    renderFieldCard(entry, { page: reward.kind === 'ability' ? `ability:${reward.id}` : undefined,
      name: details.name, category: text.withDetail(category, status), description: details.effect, icon: emblem(reward.id), rows }, army)
  }
  showEntry()
}
