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
  defenses?: readonly Row[]
  rows: readonly Row[]
}>

function heading(card: Card) {
  const box = document.createElement('div')
  box.className = 'handbook-heading'
  const copy = document.createElement('div')
  const category = document.createElement('small')
  category.textContent = card.category
  const title = document.createElement('h3')
  title.textContent = card.name
  copy.append(category, title)
  if (card.icon) {
    const icon = document.createElement('button')
    icon.type = 'button'
    icon.className = 'handbook-emblem'
    icon.ariaLabel = icon.dataset.tooltip = card.name
    icon.ariaDescription = card.description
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
    description.textContent = card.description
    copy.append(description)
  }
  box.append(copy)
  return box
}

function fact([icon, label, value, hint, tone]: Row) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'handbook-fact'
  button.ariaLabel = text.result(label, value)
  button.dataset.tooltip = hint ? button.ariaLabel : label
  button.ariaDescription = hint ?? value
  button.insertAdjacentHTML('afterbegin', factIcon(icon))
  const name = document.createElement('span')
  name.textContent = label
  const result = document.createElement('span')
  result.textContent = value
  if (tone) {
    result.className = tone
    result.insertAdjacentHTML('afterbegin', factIcon(tone === 'yes' ? 'check' : 'cross'))
  }
  button.append(name, result)
  return button
}

function group(style: string, rows: readonly Row[], label?: string) {
  const block = document.createElement('div')
  block.className = style
  if (label) {
    const title = document.createElement('small')
    title.textContent = label
    block.append(title)
  }
  block.append(...rows.map(fact))
  return block
}

export function renderCard(container: HTMLElement, card: Card): void {
  container.classList.add('handbook-card')
  const content = document.createDocumentFragment()
  content.append(heading(card))
  if (card.statsRows) content.append(group('handbook-stats', card.statsRows))
  if (card.priority?.length) content.append(group('handbook-priority', card.priority))
  if (card.hits?.length) content.append(group('handbook-hits', card.hits, card.figure ? text.direct : targets))
  if (card.defenses?.length) content.append(group('handbook-hits', card.defenses, text.incoming))
  if (card.rows.length) content.append(group('handbook-details', card.rows, card.statsRows ? text.details : undefined))
  container.replaceChildren(content)
  container.scrollTop = 0
}
