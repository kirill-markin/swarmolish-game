import type { WorldMap } from '../campaign.ts'
import { emblem } from '../emblems.ts'
import type { Kingdom, Location } from '../generation/campaign.ts'
import type { KingdomControls } from '../journal-controls.ts'
import { loadingSettlements } from '../locale/en/journal.ts'
import { captureFirst, chooseSettlement } from '../locale/en/kingdom.ts'
import { cancelSpell } from '../locale/en/skills.ts'
import { abilityLabels } from '../locale/en/upgrades.ts'
import { territoryPicker } from '../rendering/territory.ts'
import { townPreview } from '../town-offer.ts'
import { projection } from '../world-core.ts'
import type { Point } from '../world.ts'
import type { KingdomCast } from './hotbar-layout.ts'
import { spellPoint } from './spell-geometry.ts'

type Aim = {
  spell: KingdomCast
  world: Kingdom
  map: WorldMap
  owned: ReadonlyMap<number, Location>
  controls: KingdomControls
  initial?: number
  dismiss: () => void
  commit: (id: number) => void
  report: (error: Error) => void
}

export function aimKingdom({ spell, world, map, owned, controls, initial, dismiss, commit, report }: Aim) {
  const pick = territoryPicker(world.plan.sites)
  const layer = document.createElement('div')
  layer.id = 'spell-target'
  layer.innerHTML = `<svg aria-hidden="true">
    <g>
      <ellipse stroke="var(--ui-action)" stroke-dasharray="10 6" fill="none" vector-effect="non-scaling-stroke"/>
      <path stroke="currentColor" fill="currentColor" fill-opacity=".2" fill-rule="evenodd" vector-effect="non-scaling-stroke"/>
    </g>
  </svg><div class="panel" id="kingdom-tip" role="status" hidden><b></b><span></span></div>`
  const group = layer.querySelector('g')!
  const ring = layer.querySelector('ellipse')!
  const parcel = layer.querySelector('path')!
  const tip = layer.querySelector<HTMLElement>('#kingdom-tip')!
  const title = tip.querySelector('b')!
  const detail = tip.querySelector('span')!
  const panel = document.createElement('div')
  panel.className = 'panel'
  panel.id = 'spell-aim'
  panel.innerHTML = `${emblem(spell)}<div><b>${abilityLabels[spell].name}</b><span>${chooseSettlement}</span></div>
    <button class="panel" type="button" aria-label="${cancelSpell}" aria-keyshortcuts="Escape" data-tooltip="${cancelSpell}">×</button>`
  const cancel = panel.querySelector('button')!
  cancel.onclick = close
  document.querySelector('#atlas')!.append(layer)
  document.body.append(panel)
  if (spell === 'teleport' || map.strays.abilities?.has('omnipresence')) ring.remove()
  else {
    ring.setAttribute('rx', String(map.strays.range))
    ring.setAttribute('ry', String(map.strays.range * projection))
  }

  let closed = false
  let pointer: number | undefined
  let hover: Point | undefined
  let selected: Location | undefined
  let valid = false
  let rating: Location | undefined

  function preview() {
    if (!selected) return
    const site = owned.get(selected.id)
    let hint = captureFirst
    valid = false
    if (site) {
      const state = controls.state(site.id)
      const offer = townPreview(spell, state, site.id)
      valid = offer.valid
      hint = offer.hint
      if (valid && spell === 'raiseSettlement' && !state.originalLevel && !site.town && state.abilities.has('reconstruction')) {
        hint = loadingSettlements
        if (rating !== site) {
          rating = site
          void controls.rate(site).then(() => {
            if (!closed && selected?.id === site.id) preview()
          }).catch(report)
        }
      }
    }
    if (detail.textContent !== hint) detail.textContent = hint
    layer.style.color = valid ? 'var(--ui-action)' : '#ff8276'
  }

  function paint() {
    if (closed) return
    const view = map.spellView
    const { x, y, zoom } = view
    group.setAttribute('transform', `translate(${innerWidth / 2 - x * zoom} ${innerHeight / 2 - y * zoom}) scale(${zoom})`)
    const cursor = hover ?? { x: innerWidth / 2, y: innerHeight / 2 }
    const target = pick(spellPoint(cursor, view, innerWidth, innerHeight))
    if (selected !== target?.site) {
      selected = target?.site
      parcel.setAttribute('d', target?.path ?? '')
      tip.hidden = !selected
      title.textContent = selected?.name ?? ''
      preview()
    }
    if (selected) {
      tip.style.setProperty('--x', `${cursor.x}px`)
      tip.style.top = `${cursor.y}px`
      tip.classList.toggle('below', cursor.y < Math.min(256, innerHeight / 2))
    }
  }

  function refresh() {
    ring.setAttribute('cx', String(map.wizard.point.x))
    ring.setAttribute('cy', String(map.wizard.point.y * projection))
    preview()
  }

  function close() {
    if (closed) return
    closed = true
    clearInterval(timer)
    observer.disconnect()
    window.removeEventListener('keydown', key, true)
    layer.remove()
    panel.remove()
    dismiss()
  }

  function choose() {
    if (!selected) return
    preview()
    if (!valid) return
    close()
    commit(selected.id)
  }

  function key(e: KeyboardEvent) {
    if (e.code !== 'Enter' && e.code !== 'Escape') return
    e.preventDefault()
    e.stopPropagation()
    if (e.repeat) return
    if (e.code === 'Escape' || e.target === cancel) close()
    else choose()
  }

  function move(e: PointerEvent) {
    if (!e.isPrimary || (pointer !== undefined && e.pointerId !== pointer)) return
    hover = { x: e.clientX, y: e.clientY }
    paint()
  }
  function cancelPress() {
    pointer = undefined
  }
  layer.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || e.ctrlKey) return
    pointer = e.pointerId
    layer.setPointerCapture(pointer)
    move(e)
  }
  layer.onpointermove = move
  layer.onpointerup = e => {
    if (pointer !== e.pointerId) return
    pointer = undefined
    if (e.clientX < 0 || e.clientY < 0 || e.clientX >= innerWidth || e.clientY >= innerHeight) return
    move(e)
    choose()
  }
  layer.onpointercancel = layer.onlostpointercapture = e => {
    if (pointer === e.pointerId) cancelPress()
  }
  layer.oncontextmenu = e => {
    e.preventDefault()
    close()
  }
  const observer = new MutationObserver(() => {
    if (document.querySelector('dialog[open]')) close()
  })
  observer.observe(document.body, { subtree: true, attributeFilter: ['open'] })
  window.addEventListener('keydown', key, true)
  // Eligibility can change even under a stationary cursor as the wizard walks.
  const timer = window.setInterval(refresh, 200)
  // The journal centers the camera before aiming. At world edges that view may be clamped.
  const anchor = initial === undefined ? undefined : world.byId(initial)
  if (anchor) {
    const { x, y, zoom } = map.spellView
    hover = { x: innerWidth / 2 + (anchor.x - x) * zoom, y: innerHeight / 2 + (anchor.y * projection - y) * zoom }
  }
  refresh()
  paint()
  return { spell, legendary: true as const, paint, cancelPress, close }
}
