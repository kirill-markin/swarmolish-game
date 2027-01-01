import { races, type Race } from './content/races.ts'
import type { Location } from './generation/campaign-base.ts'
import { townKind } from './generation/town.ts'
import type { KingdomControls } from './journal-controls.ts'
import { conquestBonus, conversionTicks, kingdomBlock, kingdomBonuses, kingdomHealth, kingdomLimit, kingdomSpells, townGrowth,
  type KingdomAction, type KingdomState, type Town } from './kingdom.ts'
import { raceName } from './locale/en/content.ts'
import { loadingSettlements } from './locale/en/journal.ts'
import * as text from './locale/en/kingdom.ts'
import { abilityLabels } from './locale/en/upgrades.ts'
import { marker, settlementSheet } from './rendering/atlas-settlements.ts'
import { stepMs } from './world-core.ts'

const factions = Object.keys(races) as Race[]

function reason(action: KingdomAction, state: KingdomState) {
  const block = kingdomBlock(action, state)
  switch (block) {
    case undefined: return
    case 'spell': return text.learn(abilityLabels[kingdomSpells[action.kind]].name)
    case 'cooldown': return text.cooldown(Math.ceil((state.conversionReady - state.tick) * stepMs / 1000))
    case 'faction': return text.unlock
    default: return text.blocked[block]
  }
}

function growthBenefit(town: Town | undefined, next: Town, state: KingdomState) {
  const before = kingdomBonuses(town ? [town] : [], state.abilities)[next.race]
  const after = kingdomBonuses([next], state.abilities)[next.race]
  return text.growthBonus(kingdomLimit(100, after.limit - before.limit) - 100,
    kingdomHealth(100, after.health - before.health) - 100)
}

function showBonuses(panel: HTMLElement, { towns, abilities }: KingdomState) {
  const strength = kingdomBonuses(towns, abilities)
  const summary = document.createElement('div')
  summary.className = 'town-bonuses'
  summary.innerHTML = `<small>${text.armyBonuses}</small>`
  for (const race of factions) {
    const { limit, health } = strength[race]
    if (!limit) continue
    const row = document.createElement('div')
    row.textContent = text.factionBonus(raceName(race), kingdomLimit(100, limit) - 100, kingdomHealth(100, health) - 100)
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

type Controls = Omit<KingdomControls, 'cast'> & {
  fail: (error: Error) => void
  select: (id: number) => void
  cast: (action: KingdomAction) => void
}

export function renderTowns(panel: HTMLElement, owned: ReadonlyMap<number, Location>, initial: number | undefined, controls: Controls) {
  const sites = [...owned.values()]
  const menu = controls.state(sites[0].id)
  const { towns, nearby, points } = menu
  const capital = towns.find(town => town.capital)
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
    const faction = town?.ally ? text.allianceName(raceName(town.race), raceName(town.ally))
      : town ? raceName(town.race) : text.ruins
    const label = text.settlementOption(town?.capital ? text.capitalName(site.name) : site.name, faction, town?.level ?? 0)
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

    if (!town && state.abilities.has('reconstruction') && !state.originalLevel) {
      details.append(loadingSettlements)
      void controls.rate(site).then(() => {
        if (picker.isConnected && Number(picker.value) === id) show(id)
      }).catch(controls.fail)
      return
    }

    function offer(action: KingdomAction, label: string, benefit: string) {
      const button = document.createElement('button')
      button.className = 'panel'
      button.dataset.action = action.kind
      if ('race' in action) button.dataset.race = action.race
      button.textContent = label
      const unavailable = reason(action, state)
      const hint = document.createElement('span')
      hint.textContent = unavailable ?? benefit
      button.append(hint)
      button.disabled = !!unavailable
      button.onclick = () => controls.cast(action)
      details.append(button)
    }

    const growth = townGrowth(level, state)
    if (town) {
      if (growth) offer({ kind: 'raise', id, race: town.race }, text.raise(growth.level, growth.cost),
        growthBenefit(town, { ...town, level: growth.level }, state))
      else details.append(text.blocked.cap)
      offer({ kind: 'teleport', id }, abilityLabels.teleport.name, text.teleport)
      if (town.capital) {
        if (state.abilities.has('secondLife')) details.append(text.sacrifice)
      } else if (state.abilities.has('capital')) {
        offer({ kind: 'capital', id }, text.moveCapital,
          capital ? text.replaceCapital(owned.get(capital.id)!.name) : text.capitalBenefit)
      }
      for (const race of factions) {
        if (race === town.race) continue
        if (state.abilities.has('alliance') && race !== town.ally) {
          offer({ kind: 'ally', id, race }, text.ally(raceName(race)), text.allyBenefit)
        }
        offer({ kind: 'convert', id, race }, text.convert(raceName(race)),
          state.abilities.has('instantTransfiguration') ? text.instant : text.keepLevel(Math.round(conversionTicks * stepMs / 1000)))
      }
    } else if (growth) {
      for (const race of factions) offer({ kind: 'raise', id, race }, text.found(raceName(race), growth.level, growth.cost),
        growthBenefit(undefined, { id, race, level: growth.level }, state))
    }
  }

  picker.onchange = () => show(Number(picker.value))
  show(Number(picker.value))
  if (menu.abilities.has('divineConquest')) {
    panel.insertAdjacentHTML('beforeend', `
      <label for="conquest-picker"><small>${text.conquest}</small></label>
      <select id="conquest-picker" class="panel"></select>`)
    const choice = panel.querySelector<HTMLSelectElement>('#conquest-picker')!
    choice.replaceChildren(new Option(text.conquestOff, ''), ...menu.races.map(race =>
      new Option(text.conquestAs(raceName(race)), race, false, race === menu.conquestRace)))
    choice.onchange = () => controls.setConquestRace(menu.races.find(race => race === choice.value))
  }
  if (towns.length) showBonuses(panel, menu)
}
