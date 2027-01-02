import type { Page } from './bestiary-pages.ts'
import { cardLinks, pageLink } from './bestiary-terms.ts'
import { unitFor } from './content/units.ts'
import { renderCard, type Card } from './handbook-card.ts'
import type { Army } from './input/hotbar-layout.ts'
import { lazy } from './lazy.ts'
import { failedEntry, loadingEntry } from './locale/en/game.ts'
import { bestiary } from './locale/en/journal.ts'

const loadBook = lazy(bestiary, () => import('./bestiary.ts'))

export type FieldCard = Card & { page?: Page }

export function renderFieldCard(container: HTMLElement, card: FieldCard, army: Army) {
  const { figure } = card
  const page = figure ? `unit:${unitFor(figure.race, figure.id).contentId}` as const : card.page
  renderCard(container, card, cardLinks(page, visit))
  if (page) container.querySelector('h3')!.replaceChildren(pageLink(card.name, page, visit))

  function visit(target: Page, opener: HTMLButtonElement) {
    const dialog = container.closest('dialog')!
    const status = dialog.querySelector<HTMLElement>('#handbook-status')!
    const heading = dialog.querySelector('h2')!
    const scrollTop = container.scrollTop
    status.textContent = loadingEntry
    void loadBook().then(({ renderBestiary }) => {
      if (!dialog.open || !container.contains(opener) || container.hidden) return
      status.textContent = ''
      const previous = heading.textContent
      const panel = document.createElement('section')
      panel.className = 'handbook-bestiary'
      container.hidden = true
      container.after(panel)
      heading.textContent = bestiary
      function restore() {
        dialog.removeEventListener('close', restore)
        panel.remove()
        heading.textContent = previous
        container.hidden = false
        container.scrollTop = scrollTop
        if (dialog.open) opener.focus({ preventScroll: true })
      }
      dialog.addEventListener('close', restore)
      renderBestiary(panel, army, { page: target, back: restore })
    }, reason => {
      if (!dialog.open || !container.contains(opener)) return
      console.error('Cannot open Bestiary entry.', { target, reason })
      status.textContent = failedEntry
    })
  }
}
