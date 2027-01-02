import type { Page } from './bestiary-pages.ts'
import { bestiaryTerms, kingdomCategory } from './locale/en/bestiary-terms.ts'

const terms = bestiaryTerms()
const names = [...terms.keys()].sort((a, b) => b.length - a.length)
  .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${names.join('|')})(?![\\p{L}\\p{N}_])`, 'gu')

export function pageLink(name: string, page: Page, visit: (page: Page, opener: HTMLButtonElement) => void) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'handbook-link'
  button.dataset.page = page
  button.textContent = name
  button.onclick = () => visit(page, button)
  return button
}

export function cardLinks(current: Page | undefined, visit: (page: Page, opener: HTMLButtonElement) => void) {
  return (container: HTMLElement, text: string) => {
    if (text === kingdomCategory && current !== 'topic:kingdom') {
      container.append(pageLink(text, 'topic:kingdom', visit))
      return
    }
    let start = 0
    for (const match of text.matchAll(pattern)) {
      const page = terms.get(match[0])!
      if (page === current) continue
      if (match.index > start) container.append(text.slice(start, match.index))
      container.append(pageLink(match[0], page, visit))
      start = match.index + match[0].length
    }
    if (start < text.length) container.append(text.slice(start))
  }
}
