import { races, type Race } from './content/races.ts'
import type { Location } from './generation/campaign-base.ts'
import { townKind } from './generation/town.ts'
import { conquestBonus, conversionTicks, kingdomBlock, kingdomBonuses, kingdomHealth, kingdomLimit, townGrowth,
  type KingdomAction, type KingdomState } from './kingdom.ts'
import { raceName } from './locale/en/content.ts'
import * as text from './locale/en/kingdom.ts'
import { abilityLabels } from './locale/en/upgrades.ts'
import { marker, settlementSheet } from './rendering/atlas-settlements.ts'
import { stepMs } from './world-core.ts'

const factions = Object.keys(races) as Race[]
const spells = { raise: 'raiseSettlement', convert: 'transfiguration', teleport: 'teleport' } as const

function reason(action: KingdomAction, state: KingdomState) {
  const block = kingdomBlock(action, state)
  switch (block) {
    case undefined: return
    case 'spell': return text.learn(abilityLabels[spells[action.kind]].name)
    case 'cooldown': return text.cooldown(Math.ceil((state.conversionReady - state.tick) * stepMs / 1000))
    case 'faction': return text.unlock
    default: return text.blocked[block]
  }
}

function benefit(action: KingdomAction) {
  if (action.kind === 'teleport') return text.teleport
  if (action.kind === 'convert') return text.keepLevel(Math.round(conversionTicks * stepMs / 1000))
  return text.growthBonus(kingdomLimit(100, 1) - 100, kingdomHealth(100, 1) - 100)
}

function showBonuses(panel: HTMLElement, towns: KingdomState['towns']) {
  const strength = kingdomBonuses(towns)
  const summary = document.createElement('div')
  summary.className = 'town-bonuses'
  summary.innerHTML = `<small>${text.armyBonuses}</small>`
  for (const race of factions) {
    const bonus = strength[race]
    if (!bonus) continue
    const row = document.createElement('div')
    row.textContent = text.factionBonus(raceName(race), kingdomLimit(100, bonus) - 100, kingdomHealth(100, bonus) - 100)
    summary.append(row)
  }
  const points = document.createElement('b')
  points.textContent = text.conquestBonus(conquestBonus(towns))
  summary.append(points, text.presence)
  panel.append(summary)
}

type Controls = {
  state: (id: number) => KingdomState
  select: (id: number) => void
  focus: (id: number) => void
  cast: (action: KingdomAction) => void
}

export function renderTowns(panel: HTMLElement, owned: ReadonlyMap<number, Location>, initial: number | undefined, controls: Controls) {
  const sites = [...owned.values()]
  const { towns, nearby, points } = controls.state(sites[0].id)
  const byId = new Map(towns.map(town => [town.id, town]))
  sites.sort((a, b) => Number(nearby.has(b.id)) - Number(nearby.has(a.id)) || a.name.localeCompare(b.name) || a.id - b.id)
  panel.style.setProperty('--settlement-sheet', settlementSheet)
  panel.innerHTML = `
    <div class="town-heading">
      <label for="town-picker"><small>${text.settlementsOwned}</small></label>
      <b>${text.balance(points)}</b>
    </div>
    <select id="town-picker" class="panel" aria-controls="town-actions"></select>
    <div id="town-actions" aria-live="polite"></div>`
  const picker = panel.querySelector('select')!
  const details = panel.querySelector<HTMLElement>('#town-actions')!
  picker.replaceChildren(...sites.map(site => {
    const town = byId.get(site.id)
    const label = text.settlementOption(site.name, town ? raceName(town.race) : text.ruins, town?.level ?? 0)
    return new Option(label, String(site.id), false, site.id === initial)
  }))

  function show(id: number) {
    controls.select(id)
    const state = controls.state(id)
    const town = byId.get(id)
    const level = town?.level ?? 0
    details.innerHTML = `
      <div class="town-summary">
        <div><h3>${state.capacity ? text.levelLabel(level, state.capacity) : text.ruins}</h3>
          <button id="town-focus" class="panel">${text.showOnMap}</button>
        </div>
      </div>`
    details.querySelector<HTMLButtonElement>('#town-focus')!.onclick = () => controls.focus(id)
    const site = owned.get(id)!
    const icon = marker(town ? { kind: townKind(level), race: town.race } : { kind: 'Clearing', race: site.race })
    details.firstElementChild!.prepend(icon)
    if (!state.capacity) {
      details.append(text.blocked.site)
      return
    }

    function offer(action: KingdomAction, label: string) {
      const button = document.createElement('button')
      button.className = 'panel'
      button.dataset.action = action.kind
      if ('race' in action) button.dataset.race = action.race
      button.textContent = label
      const unavailable = reason(action, state)
      const hint = document.createElement('span')
      hint.textContent = unavailable ?? benefit(action)
      button.append(hint)
      button.disabled = !!unavailable
      button.onclick = () => controls.cast(action)
      details.append(button)
    }

    const growth = townGrowth(level, state.capacity)
    if (town) {
      if (growth) offer({ kind: 'raise', id, race: town.race }, text.raise(growth.level, growth.cost))
      else details.append(text.blocked.cap)
      for (const race of factions) {
        if (race !== town.race) offer({ kind: 'convert', id, race }, text.convert(raceName(race)))
      }
      offer({ kind: 'teleport', id }, abilityLabels.teleport.name)
    } else if (growth) {
      for (const race of factions) offer({ kind: 'raise', id, race }, text.found(raceName(race), growth.cost))
    }
  }

  picker.onchange = () => show(Number(picker.value))
  show(Number(picker.value))
  if (towns.length) showBonuses(panel, towns)
}
