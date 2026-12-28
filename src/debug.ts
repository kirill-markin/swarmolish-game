import { lands, races } from './content/races.ts'
import type { Rewards } from './progression.ts'
import type { Level } from './world.ts'

export function adjustDebugPoints(rewards: Rewards, unspent: readonly number[], delta: number): readonly number[] {
  if (delta <= 0) return unspent.slice(0, Math.max(0, unspent.length + delta))
  // Campaign settlement IDs are nonnegative.
  const lowest = [...rewards.keys(), ...unspent].reduce((min, id) => Math.min(min, id), 0)
  return [...unspent, ...Array.from({ length: delta }, (_, i) => lowest - i - 1)]
}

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

type DebugActions = {
  getLevel: () => Level
  jump: (number: number) => void
  replay: () => void
  regenerate: () => void
  change: (setting: Pick<Level, 'race' | 'biome'>) => void
  win: () => void
  lose: () => void
  adjustPoints: (delta: number) => void
}

export function bindDebug(development: boolean, {
  getLevel, jump, replay, regenerate, change, win, lose, adjustPoints,
}: DebugActions) {
  const panel = document.createElement('aside')
  panel.id = 'debug'
  panel.className = 'panel'
  panel.hidden = !development
  panel.setAttribute('aria-label', 'Debug')
  panel.innerHTML = `
    <div class="debug-title">
      <div id="debug-handle" title="Drag to move">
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
      <div id="debug-battle">
        <div class="debug-actions debug-outcome">
          <button id="debug-win">Force win</button>
          <button id="debug-lose">Force loss</button>
        </div>
        <form id="debug-jump">
          <label for="debug-number">Difficulty</label>
          <input id="debug-number" inputmode="numeric" pattern="[0-9]+" required autocomplete="off">
          <button>Go</button>
        </form>
        <div class="debug-steps">
          ${[-10, -5, -1, 1, 5, 10].map(n => `<button data-step="${n}">${n > 0 ? '+' : '−'}${Math.abs(n)}</button>`).join('')}
        </div>
        <div class="debug-actions debug-setting">
          <button id="debug-race" title="Switch defenders and restart this battle"><small>Defenders</small><span></span></button>
          <button id="debug-biome" title="Switch terrain and restart this battle"><small>Land</small><span></span></button>
        </div>
        <div class="debug-actions">
          <button id="debug-replay">Replay</button>
          <button id="debug-regenerate">Regenerate</button>
        </div>
        <div class="debug-seed">
          <small>Seed</small>
          <output id="debug-seed"></output>
          <button id="debug-copy">Copy</button>
        </div>
      </div>
      <div class="debug-points">
        <div class="debug-balance">Upgrade points <output id="debug-points" aria-label="Unspent upgrade points">0</output></div>
        <div class="debug-actions">
          ${[-5, -1, 1, 5].map(n => {
            const count = Math.abs(n)
            const label = `${n < 0 ? 'Remove' : 'Add'} ${count} upgrade ${count === 1 ? 'point' : 'points'}`
            return `<button data-points="${n}" aria-label="${label}">${n < 0 ? '−' : '+'}${count}</button>`
          }).join('')}
        </div>
      </div>
    </div>`
  document.body.append(panel)
  bindDrag(panel, panel.querySelector('#debug-handle')!)

  const toggle = panel.querySelector<HTMLButtonElement>('#debug-toggle')!
  const close = panel.querySelector<HTMLButtonElement>('#debug-close')!
  const controls = panel.querySelector<HTMLElement>('#debug-controls')!
  const battle = panel.querySelector<HTMLElement>('#debug-battle')!
  function setCollapsed(collapsed: boolean) {
    controls.hidden = collapsed
    toggle.setAttribute('aria-expanded', String(!collapsed))
    toggle.textContent = collapsed ? '+' : '−'
  }
  setCollapsed(matchMedia('(max-width: 600px), (max-height: 480px)').matches)
  toggle.onclick = () => setCollapsed(!controls.hidden)
  close.onclick = () => { panel.hidden = true }
  window.addEventListener('keydown', e => {
    if (e.repeat || e.metaKey || document.querySelector('dialog[open]')) return
    const secret = e.code === 'KeyD' && e.ctrlKey && e.altKey && e.shiftKey
    const backtick = development && e.code === 'Backquote' && !e.ctrlKey && !e.altKey
    if (!secret && !backtick) return
    e.preventDefault()
    panel.hidden = !panel.hidden
    if (!panel.hidden && secret) {
      setCollapsed(false)
      close.focus({ preventScroll: true })
    }
  })

  panel.querySelector<HTMLButtonElement>('#debug-win')!.onclick = win
  panel.querySelector<HTMLButtonElement>('#debug-lose')!.onclick = lose
  const balance = panel.querySelector<HTMLOutputElement>('#debug-points')!
  const pointButtons = panel.querySelectorAll<HTMLButtonElement>('[data-points]')
  for (const button of pointButtons) button.onclick = () => adjustPoints(Number(button.dataset.points))

  const input = panel.querySelector<HTMLInputElement>('#debug-number')!
  input.onfocus = () => input.select()
  input.oninput = () => {
    const n = Number(input.value)
    input.setCustomValidity(Number.isSafeInteger(n) && n >= 1 ? '' : 'Enter a positive whole difficulty up to ' + Number.MAX_SAFE_INTEGER)
  }
  panel.querySelector<HTMLFormElement>('#debug-jump')!.onsubmit = e => {
    e.preventDefault()
    jump(Number(input.value))
    input.blur()
  }

  const steps = panel.querySelectorAll<HTMLButtonElement>('[data-step]')
  for (const button of steps) button.onclick = () => jump(getLevel().number + Number(button.dataset.step))
  panel.querySelector('#debug-replay')!.addEventListener('click', replay)
  panel.querySelector('#debug-regenerate')!.addEventListener('click', regenerate)

  const race = panel.querySelector<HTMLButtonElement>('#debug-race')!
  const biome = panel.querySelector<HTMLButtonElement>('#debug-biome')!
  race.onclick = () => {
    const level = getLevel()
    change({ race: level.race === 'humans' ? 'demons' : 'humans', biome: level.biome })
  }
  biome.onclick = () => {
    const level = getLevel()
    change({ race: level.race, biome: level.biome === 'grassland' ? 'inferno' : 'grassland' })
  }

  const seed = panel.querySelector<HTMLOutputElement>('#debug-seed')!
  const copy = panel.querySelector<HTMLButtonElement>('#debug-copy')!
  copy.onclick = async () => {
    const value = seed.value
    try {
      await navigator.clipboard.writeText(value)
      if (value === seed.value) copy.textContent = 'Copied'
    } catch (error) {
      console.error('Cannot copy the battle seed', error)
      if (value === seed.value) copy.textContent = 'Copy failed'
    }
  }

  function showBattle(level: Level | undefined) {
    battle.hidden = !level
    if (!level) return
    race.querySelector('span')!.textContent = races[level.race].name
    biome.querySelector('span')!.textContent = lands[level.biome]
    input.value = String(level.number)
    input.setCustomValidity('')
    for (const button of steps) {
      const target = level.number + Number(button.dataset.step)
      button.disabled = target < 1 || !Number.isSafeInteger(target)
    }
    seed.value = String(level.seed)
    copy.textContent = 'Copy'
  }

  function showPoints(count: number) {
    balance.value = String(count)
    for (const button of pointButtons) button.disabled = Number(button.dataset.points) < 0 && !count
  }
  showPoints(0)
  return { showBattle, showPoints }
}
