import { unitFor } from './content/units.ts'
import demons from './generated/demons-figures.webp.ts'
import humans from './generated/humans-figures.webp.ts'
import type { HandbookArt } from './handbook-art.ts'
import type { Row } from './handbook-damage.ts'
import { factIcon } from './handbook-icons.ts'
import type { UnitEntry } from './handbook-units.ts'
import * as text from './locale/en/handbook-facts.ts'
import { targets } from './locale/en/handbook.ts'
import { unitRole } from './locale/en/recruits.ts'
import { figureColumn } from './rendering/portrait-size.ts'
import './input/dropdown.css'
import './handbook.css'

export type Card = Readonly<{
  name: string
  category: string
  description: string
  icon?: string
  figure?: UnitEntry
  illustration?: HandbookArt
  priority?: readonly Row[]
  statsRows?: readonly Row[]
  hits?: readonly Row[]
  examples?: readonly Row[]
  defenses?: readonly Row[]
  rows: readonly Row[]
}>

type WriteText = (container: HTMLElement, value: string) => void

function heading(card: Card, write: WriteText) {
  const box = document.createElement('div')
  box.className = 'handbook-heading'
  const copy = document.createElement('div')
  const category = document.createElement('small')
  write(category, card.category)
  const title = document.createElement('h3')
  title.textContent = card.name
  copy.append(category, title)
  if (card.icon) {
    const icon = document.createElement('span')
    icon.className = 'handbook-emblem'
    icon.ariaHidden = 'true'
    icon.innerHTML = card.icon
    box.append(icon)
  }
  if (card.figure) {
    const { race, id } = card.figure
    const unit = unitFor(race, id)
    const role = document.createElement('span')
    role.textContent = unitRole(unit.contentId)
    copy.append(role)
    const figure = document.createElement('span')
    figure.className = 'unit-figure'
    figure.style.backgroundImage = `url("${{ humans, demons }[race]}")`
    figure.style.backgroundPositionX = -112 * figureColumn[unit.art] + 'px'
    box.append(figure)
  }
  const { illustration } = card
  if (illustration) {
    const figure = document.createElement('span')
    figure.className = 'handbook-illustration'
    figure.ariaHidden = 'true'
    box.append(figure)
    void import('./handbook-art.ts').then(({ illustrate }) => illustrate(figure, illustration))
      .catch(reason => console.warn('Cannot load the handbook illustration.', { reason }))
  }
  if (card.description) {
    const description = document.createElement('p')
    write(description, card.description)
    copy.append(description)
  }
  box.append(copy)
  return box
}

function fact([icon, label, value, hint, tone]: Row, write: WriteText) {
  const name = document.createElement('span')
  const result = document.createElement('span')
  write(name, label)
  write(result, value)
  let row: HTMLElement
  if (hint && hint !== label && hint !== value) {
    const button = document.createElement('button')
    button.type = 'button'
    button.ariaLabel = button.dataset.tooltip = text.result(label, value)
    button.ariaDescription = hint
    button.innerHTML = factIcon(icon)
    if (name.childElementCount || result.childElementCount) {
      button.className = 'handbook-tip'
      row = document.createElement('div')
      row.append(button)
    } else row = button
  } else {
    row = document.createElement('div')
    row.innerHTML = factIcon(icon)
  }
  row.className = 'handbook-fact'
  if (tone) {
    result.className = tone
    result.insertAdjacentHTML('afterbegin', factIcon(tone === 'yes' ? 'check' : 'cross'))
  }
  row.append(name, result)
  return row
}

function group(style: string, rows: readonly Row[], write: WriteText, label?: string) {
  const block = document.createElement('div')
  block.className = style
  if (label) {
    const title = document.createElement('small')
    title.textContent = label
    block.append(title)
  }
  block.append(...rows.map(row => fact(row, write)))
  return block
}

function damageExamples(rows: readonly Row[], write: WriteText) {
  const details = document.createElement('details')
  details.className = 'handbook-examples'
  const summary = document.createElement('summary')
  summary.className = 'dropdown'
  summary.textContent = text.damageExamples
  details.append(summary)
  for (const [icon, label, value, reason, tone] of rows) {
    const row = fact([icon, label, value, undefined, tone], write)
    if (reason) {
      const explanation = document.createElement('p')
      write(explanation, reason)
      row.append(explanation)
    }
    details.append(row)
  }
  return details
}

export function renderCard(container: HTMLElement, card: Card, links?: WriteText): void {
  const write: WriteText = links ?? ((target, value) => { target.textContent = value })
  container.classList.add('handbook-card')
  const content = document.createDocumentFragment()
  content.append(heading(card, write))
  if (card.statsRows) content.append(group('handbook-stats', card.statsRows, write))
  if (card.priority?.length) content.append(group('handbook-priority', card.priority, write))
  if (card.hits?.length) content.append(group('handbook-hits', card.hits, write, card.figure ? text.direct : targets))
  if (card.examples?.length) content.append(damageExamples(card.examples, write))
  if (card.defenses?.length) content.append(group('handbook-hits', card.defenses, write, text.incoming))
  if (card.rows.length) content.append(group('handbook-details', card.rows, write, card.statsRows ? text.details : undefined))
  container.replaceChildren(content)
  container.scrollTop = 0
}
