import { races, type Race } from './content/races.ts'
import type { Location } from './generation/campaign-base.ts'
import { townKind } from './generation/town.ts'
import type { KingdomControls } from './journal-controls.ts'
import { dropdown } from './input/dropdown.ts'
import type { KingdomCast } from './input/hotbar-layout.ts'
import { conquestBonus, kingdomBonuses, kingdomDamage, kingdomHealth, kingdomLimit, type KingdomState } from './kingdom.ts'
import { townPreview } from './town-offer.ts'
import { raceName } from './locale/en/content.ts'
import { loadingSettlements } from './locale/en/journal.ts'
import * as text from './locale/en/kingdom.ts'
import { abilityLabels } from './locale/en/upgrades.ts'
import { marker, settlementSheet } from './rendering/atlas-settlements.ts'

const factions = Object.keys(races) as Race[]

function showBonuses(panel: HTMLElement, { towns, abilities }: KingdomState) {
  const strength = kingdomBonuses(towns, abilities)
  const summary = document.createElement('div')
  summary.className = 'town-bonuses'
  summary.innerHTML = `<small>${text.armyBonuses}</small>`
  for (const race of factions) {
    const { limit, health, damage } = strength[race]
    if (!limit) continue
    const row = document.createElement('div')
    row.textContent = text.factionBonus(raceName(race), kingdomLimit(100, limit) - 100,
      kingdomHealth(100, health) - 100, kingdomDamage(100, damage) - 100)
    summary.append(row)
  }
  const points = document.createElement('b')
  points.textContent = text.conquestBonus(conquestBonus(towns))
  summary.append(points)
  if (abilities.has('empireOfMagic')) summary.append(text.empire)
  else {
    summary.append(abilities.has('borderlands') ? text.borderlands : text.presence)
    if (abilities.has('arcaneTowers')) summary.append(' ', text.towers)
  }
  panel.append(summary)
}

type Controls = Omit<KingdomControls, 'confirm'> & {
  fail: (error: Error) => void
  select: (id: number) => void
}

export function renderTowns(panel: HTMLElement, owned: ReadonlyMap<number, Location>, initial: number | undefined, controls: Controls) {
  const sites = [...owned.values()]
  const menu = controls.state(sites[0].id)
  const { towns, nearby, points } = menu
  const byId = new Map(towns.map(town => [town.id, town]))
  sites.sort((a, b) => Number(nearby.has(b.id)) - Number(nearby.has(a.id)) || a.name.localeCompare(b.name) || a.id - b.id)
  panel.style.setProperty('--settlement-sheet', settlementSheet)
  panel.innerHTML = `
    <div class="town-heading">
      <label for="town-picker"><small>${text.settlementsOwned}</small></label>
      <b>${text.balance(points)}</b>
    </div>
    <div id="town-actions" aria-live="polite"></div>`
  const details = panel.querySelector<HTMLElement>('#town-actions')!
  const picker = dropdown(panel.querySelector('label')!, sites.map(site => {
    const town = byId.get(site.id)
    const faction = town?.ally ? text.allianceName(raceName(town.race), raceName(town.ally))
      : town ? raceName(town.race) : text.ruins
    const label = text.settlementOption(town?.capital ? text.capitalName(site.name) : site.name, faction, town?.level ?? 0)
    return { label, value: site.id }
  }), initial, show)
  details.before(picker.button, picker.list)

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

    if (!town && state.abilities.has('reconstruction') && !state.originalLevel) {
      details.append(loadingSettlements)
      void controls.rate(site).then(() => {
        if (picker.button.isConnected && Number(picker.button.value) === id) show(id)
      }).catch(controls.fail)
      return
    }

    function shortcut(spell: KingdomCast) {
      if (!state.abilities.has(spell)) return
      const { hint, valid } = townPreview(spell, state, id)
      const button = document.createElement('button')
      button.className = 'panel'
      button.dataset.action = spell
      button.textContent = text.aim(abilityLabels[spell].name)
      const description = document.createElement('span')
      description.textContent = hint
      button.append(description)
      button.disabled = !valid
      button.onclick = () => controls.aim(spell, id)
      details.append(button)
    }

    if (!state.abilities.has('raiseSettlement')) details.append(text.learn(abilityLabels.raiseSettlement.name))
    else shortcut('raiseSettlement')
    if (town) {
      shortcut('teleport')
      if (!town.capital) shortcut('capital')
      else if (state.abilities.has('secondLife')) details.append(text.sacrifice)
      shortcut('alliance')
      shortcut('transfiguration')
    }
  }

  show(Number(picker.button.value))
  if (menu.abilities.has('divineConquest')) {
    const mode = document.createElement('p')
    mode.className = 'conquest-mode'
    mode.textContent = text.conquestMode(menu.conquestRace ? text.conquestAs(raceName(menu.conquestRace)) : text.conquestOff)
    panel.append(mode)
  }
  if (towns.length) showBonuses(panel, menu)
}
