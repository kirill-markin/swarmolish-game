import { track } from './analytics.ts'
import type { WorldMap } from './campaign.ts'
import type { Race } from './content/races.ts'
import { bindBackdropDismiss } from './dialog-dismiss.ts'
import type { Location } from './generation/campaign-base.ts'
import type { KingdomCast } from './input/hotbar-layout.ts'
import { kingdomAction, kingdomBonuses, kingdomHealth, kingdomLimit, type KingdomState } from './kingdom.ts'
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
  return {
    form, details,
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

export function conquestChoice(races: readonly Race[], current: Race | undefined) {
  const choices = [undefined, ...races].map(race => ({ race }))
  const { form, show } = prompt('divineConquest', text.chooseFaction, text.conquestPrompt, choices)
  for (const [index, { race }] of choices.entries()) {
    const button = document.createElement('button')
    button.className = 'panel'
    button.value = String(index)
    button.dataset.race = race ?? 'off'
    button.textContent = race ? text.conquestAs(raceName(race)) : text.conquestOff
    button.ariaPressed = String(race === current)
    form.insertBefore(button, form.lastElementChild)
  }
  return show()
}

export function townChoice(spell: KingdomCast, state: KingdomState, site: Location, owned: ReadonlyMap<number, Location>) {
  const { id } = site
  const { hint, actions } = townOffer(spell, state, id)
  if (spell === 'teleport' && actions.length) return actions[0]
  const town = state.towns.find(t => t.id === id)
  const name = town ? text.settlementOption(site.name, raceName(town.race), town.level) : site.name
  const { form, details, show } = prompt(spell, name, hint, actions)
  if (!actions.length) return show()
  if (spell === 'capital') {
    const capital = state.towns.find(other => other.capital)
    if (capital) details.textContent = text.replaceCapital(owned.get(capital.id)!.name)
  }
  if (spell === 'raiseSettlement') {
    const cast = kingdomAction(actions[0], state)!
    if (cast.kind === 'raise') {
      const { race } = cast.town
      const before = kingdomBonuses(town ? [town] : [], state.abilities)[race]
      const after = kingdomBonuses([cast.town], state.abilities)[race]
      const limit = kingdomLimit(100, after.limit - before.limit) - 100
      const health = kingdomHealth(100, after.health - before.health) - 100
      details.textContent = text.growthBonus(limit, health)
      const points = document.createElement('small')
      points.textContent = text.balance(state.points)
      details.append(points)
    }
  }
  const cast = document.createElement('button')
  cast.id = 'cast-town'
  cast.className = 'panel'
  cast.textContent = castSpell
  cast.value = '0'
  if (spell === 'transfiguration' || spell === 'alliance' || !town) {
    const select = document.createElement('select')
    select.className = 'panel'
    select.id = 'cast-faction'
    select.ariaLabel = text.chooseFaction
    for (const [index, action] of actions.entries()) {
      if ('race' in action) select.add(new Option(raceName(action.race), String(index)))
    }
    const label = document.createElement('label')
    label.htmlFor = select.id
    label.textContent = text.chooseFaction
    select.onchange = () => { cast.value = select.value }
    form.prepend(label, select)
  }
  form.append(cast)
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
