import { biomeFor } from './content/biomes.ts'
import { track } from './analytics.ts'
import { races, type Race } from './content/races.ts'
import type { Location } from './generation/campaign-base.ts'
import type { Rewards } from './progression.ts'
import type { Point } from './world.ts'
import './debug.css'

function bindDrag(panel: HTMLElement, handle: HTMLElement) {
  function place(x: number, y: number) {
    panel.style.left = `${Math.max(8, Math.min(x, innerWidth - panel.offsetWidth - 8))}px`
    panel.style.top = `${Math.max(8, Math.min(y, innerHeight - panel.offsetHeight - 8))}px`
  }

  let drag: { id: number, dx: number, dy: number } | undefined
  handle.onpointerdown = e => {
    if (drag || !e.isPrimary || e.button !== 0) return
    handle.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, dx: e.clientX - panel.offsetLeft, dy: e.clientY - panel.offsetTop }
  }
  function move(e: PointerEvent) {
    if (drag?.id === e.pointerId) place(e.clientX - drag.dx, e.clientY - drag.dy)
  }
  handle.onpointermove = move
  handle.onlostpointercapture = handle.onpointercancel = e => {
    if (drag?.id === e.pointerId) drag = undefined
  }
  // A quick drag can end outside the handle before the first captured move.
  window.addEventListener('pointerup', e => {
    if (drag?.id !== e.pointerId) return
    move(e)
    drag = undefined
  })
  window.addEventListener('blur', () => { drag = undefined })

  const fit = () => {
    if (!panel.hidden) place(panel.offsetLeft, panel.offsetTop)
  }
  window.addEventListener('resize', fit)
  new ResizeObserver(fit).observe(panel)
}

export type DebugActions = {
  owned: ReadonlyMap<number, Location>
  race: () => Race
  switchFaction: () => void
  points: () => number
  hasOnboardings: () => boolean
  skipOnboardings: () => void
  jump: (site: Location) => void
  close: () => void
  restart: (site: Location) => void
  win: (site: Location) => void
  adjustPoints: (delta: number) => void
  maxSkills: (rewards: Rewards) => void
}

type DebugOptions = DebugActions & {
  showRanges: (enabled: boolean) => void
  sites: () => readonly Location[] | undefined
  rateAll: () => Promise<void>
  report: (error: Error) => void
  center: () => Point
  worldSeed: number
}

export function bindDebug(options: DebugOptions) {
  const development = import.meta.env.DEV && import.meta.env.VITE_DEBUG !== 'false'
  let panel = development ? createWindow(true, options) : undefined
  window.addEventListener('keydown', e => {
    if (e.repeat || e.metaKey || document.querySelector('dialog[open]')) return
    const secret = e.code === 'KeyD' && e.ctrlKey && e.altKey && e.shiftKey
    const backtick = development && e.code === 'Backquote' && !e.ctrlKey && !e.altKey
    if (!secret && !backtick) return
    e.preventDefault()
    panel ??= createWindow(false, options)
    panel.toggle(secret)
  })
  return () => panel?.refresh()
}

function nearest(sites: readonly Location[], center: Point) {
  let closest = sites[0], distance = Infinity
  for (const site of sites) {
    const d = (site.x - center.x) ** 2 + (site.y - center.y) ** 2
    if (d < distance) {
      closest = site
      distance = d
    }
  }
  return closest
}

function createWindow(visible: boolean, {
  showRanges,
  owned, points, race, switchFaction, hasOnboardings, skipOnboardings, jump, restart, win, adjustPoints, maxSkills, close: onClose, sites, rateAll, report, center, worldSeed,
}: DebugOptions) {
  const panel = document.createElement('aside')
  panel.id = 'debug'
  panel.className = 'panel'
  panel.hidden = !visible
  panel.setAttribute('aria-label', 'Debug')
  panel.innerHTML = `
    <div class="debug-title">
      <div id="debug-handle" data-tooltip="Drag to move">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path fill="#fff1ce" d="M9 1h3v2h-2v3h3V4h2v4h-2v2H9l-5 5H1v-3l5-5V4h1V2h2z"/>
          <path fill="#b98653" d="M1 14h3l5-5h4V8h2v1h-1v1H9l-5 5H1z"/>
          <path fill="#302734" d="M3 12h2v1H3z"/>
        </svg>
        Debug
      </div>
      <button id="debug-toggle" aria-label="Toggle debug controls" aria-controls="debug-controls" aria-expanded="true">−</button>
      <button id="debug-close" aria-label="Close debug window">×</button>
    </div>
    <div id="debug-controls">
      <fieldset id="debug-battle" disabled>
        <strong id="debug-name">Preparing world…</strong>
        <div id="debug-details"></div>
        <div class="debug-actions debug-outcome">
          <button id="debug-win">Force win</button>
          <button id="debug-replay">Restart</button>
        </div>
        <form id="debug-jump">
          <label for="debug-number">Difficulty</label>
          <input id="debug-number" inputmode="numeric" pattern="[0-9]+" required autocomplete="off">
          <button>Go</button>
        </form>
        <div class="debug-steps">
          ${[-10, -5, -1, 1, 5, 10].map(n => `<button data-step="${n}">${n > 0 ? '+' : '−'}${Math.abs(n)}</button>`).join('')}
        </div>
      </fieldset>
      <div class="debug-seed">
        <small>World seed</small>
        <output id="debug-seed"></output>
        <button id="debug-copy">Copy</button>
      </div>
      <div class="debug-points">
        <div class="debug-balance">Upgrade points <output id="debug-points" aria-label="Unspent upgrade points"></output></div>
        <div class="debug-actions">
          ${[-5, -1, 1, 5].map(n => {
            const count = Math.abs(n)
            const label = `${n < 0 ? 'Remove' : 'Add'} ${count} upgrade ${count === 1 ? 'point' : 'points'}`
            return `<button data-points="${n}" aria-label="${label}">${n < 0 ? '−' : '+'}${count}</button>`
          }).join('')}
        </div>
      </div>
      <button id="debug-ranges" aria-pressed="false" data-tooltip="Building ranges"
        aria-description="Yellow for direct fire, pink for artillery, orange for walls, green for healing and cyan for repairs.">Show ranges</button>
      <button id="debug-max-skills" disabled>Max all skills</button>
      <button id="debug-faction"></button>
      <button id="debug-skip-onboardings">Skip all onboardings</button>
    </div>`
  document.body.append(panel)
  bindDrag(panel, panel.querySelector('#debug-handle')!)

  const toggle = panel.querySelector<HTMLButtonElement>('#debug-toggle')!
  const close = panel.querySelector<HTMLButtonElement>('#debug-close')!
  const controls = panel.querySelector<HTMLElement>('#debug-controls')!
  const battle = panel.querySelector<HTMLFieldSetElement>('#debug-battle')!
  function setCollapsed(collapsed: boolean) {
    controls.hidden = collapsed
    toggle.setAttribute('aria-expanded', String(!collapsed))
    toggle.textContent = collapsed ? '+' : '−'
  }
  setCollapsed(matchMedia('(max-width: 600px), (max-height: 480px)').matches)
  toggle.onclick = () => {
    setCollapsed(!controls.hidden)
    if (controls.hidden) track('debug_collapsed', {})
    else track('debug_expanded', {})
  }
  const ranges = panel.querySelector<HTMLButtonElement>('#debug-ranges')!
  function setRanges(enabled: boolean) {
    ranges.ariaPressed = String(enabled)
    showRanges(enabled)
  }
  ranges.onclick = () => setRanges(ranges.ariaPressed !== 'true')
  function hide() {
    setRanges(false)
    target = undefined
    panel.hidden = true
    track('debug_closed', {})
    onClose()
  }
  close.onclick = hide
  function toggleWindow(expand: boolean) {
    if (!panel.hidden) return hide()
    panel.hidden = false
    track('debug_opened', {})
    if (expand) {
      setCollapsed(false)
      close.focus({ preventScroll: true })
    }
    refresh()
  }

  const name = panel.querySelector<HTMLElement>('#debug-name')!
  const details = panel.querySelector<HTMLElement>('#debug-details')!
  const victory = panel.querySelector<HTMLButtonElement>('#debug-win')!
  const replay = panel.querySelector<HTMLButtonElement>('#debug-replay')!
  let target: Location | undefined
  victory.onclick = () => {
    if (target && !owned.has(target.id)) win(target)
  }
  replay.onclick = () => {
    if (!target || owned.has(target.id)) return
    jump(target)
    restart(target)
  }
  const balance = panel.querySelector<HTMLOutputElement>('#debug-points')!
  const pointButtons = panel.querySelectorAll<HTMLButtonElement>('[data-points]')
  for (const button of pointButtons) button.onclick = () => adjustPoints(Number(button.dataset.points))
  const max = panel.querySelector<HTMLButtonElement>('#debug-max-skills')!
  void import('./upgrade-trees/index.ts').then(({ maxSkillRewards }) => {
    max.onclick = () => maxSkills(maxSkillRewards(race()))
    max.disabled = false
  }).catch(report)
  const faction = panel.querySelector<HTMLButtonElement>('#debug-faction')!
  faction.onclick = switchFaction
  const skip = panel.querySelector<HTMLButtonElement>('#debug-skip-onboardings')!
  skip.onclick = skipOnboardings

  const input = panel.querySelector<HTMLInputElement>('#debug-number')!
  const steps = panel.querySelectorAll<HTMLButtonElement>('[data-step]')
  let preparing = false
  let maximum = 0
  let scores: number[] = []
  function go(number: number) {
    const matches = sites()!.filter(site => site.difficulty === number)
    const open = matches.filter(site => !owned.has(site.id))
    const destination = nearest(open.length ? open : matches, center())
    input.value = String(destination.difficulty)
    jump(destination)
  }
  input.onfocus = () => input.select()
  input.oninput = () => {
    const n = Number(input.value)
    input.setCustomValidity(scores.includes(n) ? '' : 'No settlement has this difficulty.')
  }
  panel.querySelector<HTMLFormElement>('#debug-jump')!.onsubmit = e => {
    e.preventDefault()
    go(Number(input.value))
    input.blur()
  }
  for (const button of steps) button.onclick = () => {
    const step = Number(button.dataset.step)
    const n = target!.difficulty + step
    go(step > 0 ? scores.find(s => s >= n)! : scores.findLast(s => s <= n)!)
  }

  const seed = panel.querySelector<HTMLOutputElement>('#debug-seed')!
  seed.value = String(worldSeed)
  const copy = panel.querySelector<HTMLButtonElement>('#debug-copy')!
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(seed.value)
      copy.textContent = 'Copied'
    } catch (error) {
      console.error('Cannot copy the world seed', error)
      copy.textContent = 'Copy failed'
    }
  }

  function refresh() {
    if (panel.hidden) return
    const label = race() === 'demons' ? 'Swap rosters · Humans first' : 'Swap rosters · Demons first'
    if (faction.textContent !== label) faction.textContent = label
    const disabled = !hasOnboardings()
    if (skip.disabled !== disabled) skip.disabled = disabled
    const count = points()
    if (balance.value !== String(count)) {
      balance.value = String(count)
      for (const button of pointButtons) button.disabled = Number(button.dataset.points) < 0 && !count
    }
    const all = sites()
    if (!all) return
    if (!maximum) {
      if (!preparing) {
        preparing = true
        void rateAll().then(() => {
          scores = [...new Set(all.map(site => site.difficulty))].sort((a, b) => a - b)
          refresh()
        }).catch(report)
      }
      if (!scores.length) return
      maximum = scores.at(-1)!
      input.ariaDescription = input.dataset.tooltip = 'Difficulty 1–' + maximum
      battle.disabled = false
    }
    const next = nearest(all, center())
    const captured = owned.has(next.id)
    if (target === next && victory.disabled === captured) return
    target = next
    name.textContent = next.name + (captured ? ' · Captured' : '')
    details.textContent = [next.id ? next.kind : 'Clearing', races[next.race].name, biomeFor(next.biome).name].join(' · ')
    victory.disabled = replay.disabled = captured
    input.value = String(next.difficulty)
    input.setCustomValidity('')
    for (const button of steps) {
      const n = next.difficulty + Number(button.dataset.step)
      button.disabled = n < 1 || n > maximum
    }
  }
  refresh()
  return { refresh, toggle: toggleWindow }
}
