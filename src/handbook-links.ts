import { track } from './analytics.ts'
import type { HandbookLink } from './bestiary.ts'
import type { Page } from './bestiary-pages.ts'
import { cardLinks, pageLink } from './bestiary-terms.ts'
import { unitFor } from './content/units.ts'
import { renderCard, type Card } from './handbook-card.ts'

export type FieldCard = Card & { page?: Page }

export function renderFieldCard(container: HTMLElement, card: FieldCard) {
  const { figure } = card
  const page = figure ? `unit:${unitFor(figure.race, figure.id).contentId}` as const : card.page
  renderCard(container, card, cardLinks(page, visit))
  if (page) container.querySelector('h3')!.replaceChildren(pageLink(card.name, page, visit))

  function visit(target: Page, opener: HTMLButtonElement) {
    const handbook = container.closest('dialog')!
    const journal = document.querySelector<HTMLDialogElement>('#journal')!
    const scrollTop = container.scrollTop
    // An upgrade preview can reuse the handbook while the Journal is open.
    const content = [...container.childNodes]
    function back() {
      container.replaceChildren(...content)
      handbook.showModal()
      track('menu_opened', { menu: 'handbook' })
      container.scrollTop = scrollTop
      opener.focus({ preventScroll: true })
    }
    handbook.close()
    document.querySelector<HTMLDialogElement>('#army-picker[open]')?.close()
    journal.dispatchEvent(new CustomEvent<HandbookLink>('bestiary-link', { detail: { page: target, back } }))
  }
}
