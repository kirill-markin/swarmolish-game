import './dropdown.css'

type Choice = { value: number, label: string }

export function dropdown(title: HTMLLabelElement, choices: Choice[], initial: number | undefined, change: (value: number) => void) {
  const button = document.createElement('button')
  button.id = title.htmlFor
  title.id = button.id + '-label'
  const list = document.createElement('div')
  list.id = button.id + '-options'
  list.className = 'dropdown-options'
  list.role = 'listbox'
  list.popover = 'auto'
  list.tabIndex = -1
  list.setAttribute('aria-labelledby', title.id)
  button.type = 'button'
  button.className = 'dropdown'
  button.role = 'combobox'
  button.ariaExpanded = 'false'
  button.setAttribute('aria-controls', list.id)
  button.popoverTargetElement = list
  const label = document.createElement('span')
  button.append(label)

  let selected = choices.findIndex(choice => choice.value === initial)
  if (selected < 0) selected = 0
  let active = selected
  const rows = choices.map(({ label }, index) => {
    const row = document.createElement('div')
    row.id = list.id + '-' + index
    row.role = 'option'
    row.textContent = label
    row.onclick = () => choose(index)
    return row
  })
  list.replaceChildren(...rows)

  function display(index: number) {
    rows[selected].ariaSelected = 'false'
    selected = index
    rows[index].ariaSelected = 'true'
    label.textContent = choices[index].label
    button.value = String(choices[index].value)
  }
  display(selected)

  function choose(index: number) {
    list.hidePopover()
    button.focus({ preventScroll: true })
    if (selected === index) return
    display(index)
    change(choices[index].value)
  }

  function highlight(index: number) {
    rows[active].classList.remove('active')
    active = index
    rows[index].classList.add('active')
    button.setAttribute('aria-activedescendant', rows[index].id)
    rows[index].scrollIntoView({ block: 'nearest' })
  }

  let listeners: AbortController
  let prefix = ''
  let lastKey = 0
  list.onbeforetoggle = event => {
    const open = event.newState === 'open'
    button.ariaExpanded = String(open)
    if (!open) {
      listeners.abort()
      rows[active].classList.remove('active')
      button.removeAttribute('aria-activedescendant')
      prefix = ''
      return
    }
    button.focus({ preventScroll: true })
    const rect = button.getBoundingClientRect()
    const below = innerHeight - rect.bottom
    const above = below < Math.min(300, choices.length * 48 + 20) && rect.top > below
    list.style.left = rect.left + 'px'
    list.style.width = rect.width + 'px'
    list.style.top = above ? 'auto' : rect.bottom + 5 + 'px'
    list.style.bottom = above ? innerHeight - rect.top + 5 + 'px' : 'auto'
    list.style.maxHeight = Math.min(300, (above ? rect.top : below) - 14) + 'px'
    active = selected
    listeners = new AbortController()
    const { signal } = listeners
    window.addEventListener('resize', () => list.hidePopover(), { signal })
    window.addEventListener('scroll', e => {
      if (e.target !== list) list.hidePopover()
    }, { capture: true, signal })
  }
  list.ontoggle = () => {
    if (list.matches(':popover-open')) highlight(active)
  }
  list.onmousedown = event => {
    if (event.target !== list) event.preventDefault()
  }
  button.onkeydown = event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const { key } = event
    const open = list.matches(':popover-open')
    if (key === 'Tab') {
      if (open) list.hidePopover()
      return
    }
    if (key === 'Enter' || key === ' ') {
      if (open) {
        event.preventDefault()
        choose(active)
      }
      return
    }
    if (key.length !== 1 && !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return
    event.preventDefault()
    event.stopPropagation()
    if (!open) button.click()
    if (key === 'Home') highlight(0)
    else if (key === 'End') highlight(rows.length - 1)
    else if (key === 'ArrowUp') highlight(Math.max(0, active - 1))
    else if (key === 'ArrowDown') highlight(Math.min(rows.length - 1, active + 1))
    else {
      prefix = (event.timeStamp - lastKey < 600 ? prefix : '') + key.toLowerCase()
      lastKey = event.timeStamp
      const index = choices.findIndex(choice => choice.label.toLowerCase().startsWith(prefix))
      if (index >= 0) highlight(index)
    }
  }
  return { button, list }
}
