import { track } from './analytics.ts'
import type { WorldMap } from './campaign.ts'
import { races, type Race } from './content/races.ts'
import { bindBackdropDismiss } from './dialog-dismiss.ts'
import { factionChoices } from './faction-icons.ts'
import type { Location } from './generation/campaign-base.ts'
import type { KingdomCast } from './input/hotbar-layout.ts'
import { kingdomAction, kingdomBonuses, kingdomHealth, kingdomLimit, type KingdomAction, type KingdomState, type Town } from './kingdom.ts'
import { raceName } from './locale/en/content.ts'
import * as text from './locale/en/kingdom.ts'
import { cancelSpell, castSpell } from './locale/en/skills.ts'
import { abilityLabels } from './locale/en/upgrades.ts'
import { preferences } from './preferences.ts'
import { townOffer } from './town-offer.ts'
import { projection } from './world.ts'
import './town-cast.css'

function prompt<Choice>(spell: KingdomCast, title: string, hint: string, choices: Choice[]) {
  const dialog = document.createElement('dialog')
  dialog.id = 'kingdom-cast'
  dialog.className = 'panel'
  dialog.setAttribute('closedby', 'any')
  if (!('closedBy' in HTMLDialogElement.prototype)) bindBackdropDismiss(dialog)
  dialog.setAttribute('aria-labelledby', 'kingdom-cast-title')
  dialog.setAttribute('aria-describedby', 'kingdom-cast-info')
  dialog.innerHTML = `
    <h2 id="kingdom-cast-title">${abilityLabels[spell].name}</h2>
    <div id="kingdom-cast-info">
      <small></small>
      <strong></strong>
      <div></div>
    </div>
    <form method="dialog">
      <button value="" class="panel" autofocus>${cancelSpell}</button>
    </form>`
  dialog.onkeydown = event => event.stopPropagation()
  dialog.querySelector('small')!.textContent = title
  dialog.querySelector('strong')!.textContent = hint
  const form = dialog.querySelector('form')!
  const details = dialog.querySelector<HTMLElement>('#kingdom-cast-info div')!
  const cast = document.createElement('button')
  cast.id = 'cast-town'
  cast.className = 'panel'
  cast.textContent = castSpell
  cast.value = '0'
  if (choices.length) form.append(cast)
  return {
    form, cast, details,
    show() {
      return new Promise<Choice | undefined>(resolve => {
        dialog.onclose = () => {
          dialog.remove()
          resolve(dialog.returnValue ? choices[Number(dialog.returnValue)] : undefined)
        }
        document.body.append(dialog)
        dialog.showModal()
        track('menu_opened', { menu: 'kingdomCast' })
      })
    },
  }
}

function factionPicker(form: HTMLFormElement, cast: HTMLButtonElement,
  choices: readonly (KingdomAction | { race: Race | undefined })[], town?: Town) {
  const group = document.createElement('div')
  group.id = 'cast-faction'
  group.role = 'group'
  group.ariaLabel = text.chooseFaction
  const hint = document.createElement('span')
  hint.role = 'status'
  hint.textContent = text.chooseFaction
  group.append(hint)
  let selected: HTMLButtonElement | undefined
  cast.disabled = true
  cast.value = ''

  function option(id: string, name: string, icon: string, index: number) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'panel'
    button.dataset.race = id
    button.innerHTML = icon
    button.append(name)
    button.ariaPressed = 'false'
    group.append(button)
    if (index < 0) {
      const reason = id === town?.race ? text.sameFaction : id === town?.ally ? text.alreadyAllied
        : id in races ? text.unlockFaction : text.futureFaction
      button.ariaDisabled = 'true'
      button.dataset.tooltip = name
      button.ariaDescription = reason
      button.onclick = () => { hint.textContent = reason }
      return
    }
    button.onclick = () => {
      hint.textContent = text.chooseFaction
      if (selected) selected.ariaPressed = 'false'
      selected = selected === button ? undefined : button
      if (selected) selected.ariaPressed = 'true'
      cast.disabled = !selected
      cast.value = selected ? String(index) : ''
    }
  }
  for (const { id, name, icon } of factionChoices) {
    option(id, name, icon, choices.findIndex(choice => 'race' in choice && choice.race === id))
  }
  const off = choices.findIndex(choice => 'race' in choice && choice.race === undefined)
  if (off >= 0) option('off', text.conquestOff, '', off)
  form.prepend(group)
}

export function conquestChoice(unlocked: readonly Race[], current: Race | undefined) {
  const choices = [undefined, ...unlocked].map(race => ({ race }))
  const mode = current ? text.conquestAs(raceName(current)) : text.conquestOff
  const { form, cast, show } = prompt('divineConquest', text.currentMode(mode), text.conquestPrompt, choices)
  factionPicker(form, cast, choices)
  return show()
}

export function townChoice(spell: KingdomCast, state: KingdomState, site: Location, owned: ReadonlyMap<number, Location>) {
  const { id } = site
  const { hint, actions } = townOffer(spell, state, id)
  if (spell === 'teleport' && actions.length) return actions[0]
  const town = state.towns.find(t => t.id === id)
  const name = town ? text.settlementOption(site.name, raceName(town.race), town.level) : site.name
  const { form, cast, details, show } = prompt(spell, name, hint, actions)
  if (!actions.length) return show()
  if (spell === 'capital') {
    const capital = state.towns.find(other => other.capital)
    if (capital) details.textContent = text.replaceCapital(owned.get(capital.id)!.name)
  }
  if (spell === 'raiseSettlement') {
    const growth = kingdomAction(actions[0], state)!
    if (growth.kind === 'raise') {
      const { race } = growth.town
      const before = kingdomBonuses(town ? [town] : [], state.abilities)[race]
      const after = kingdomBonuses([growth.town], state.abilities)[race]
      const limit = kingdomLimit(100, after.limit - before.limit) - 100
      const health = kingdomHealth(100, after.health - before.health) - 100
      details.textContent = text.growthBonus(limit, health)
      const points = document.createElement('small')
      points.textContent = text.balance(state.points)
      details.append(points)
    }
  }
  if (spell === 'transfiguration' || spell === 'alliance' || !town) {
    factionPicker(form, cast, actions, town)
  }
  return show()
}

export function settlementLight(map: WorldMap, site: Location, race: Race) {
  if (!preferences.effects || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const light = document.createElement('div')
  light.className = 'settlement-light'
  light.dataset.race = race
  document.body.append(light)
  function project() {
    if (!light.isConnected) return
    const { x, y, zoom } = map.spellView
    light.style.left = innerWidth / 2 + (site.x - x) * zoom + 'px'
    light.style.top = innerHeight / 2 + (site.y * projection - y) * zoom + 'px'
    light.style.width = Math.min(900, Math.max(144, zoom * 1050)) + 'px'
    requestAnimationFrame(project)
  }
  project()
  return () => {
    const flash = light.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 620, easing: 'ease-out' })
    flash.onfinish = flash.oncancel = () => light.remove()
  }
}
