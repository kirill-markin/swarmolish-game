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

export function writeTerms(current: Page | undefined, text: string, write: (value: string, page?: Page) => void) {
  if (text === kingdomCategory && current !== 'topic:kingdom') {
    write(text, 'topic:kingdom')
    return
  }
  let start = 0
  for (const match of text.matchAll(pattern)) {
    const page = terms.get(match[0])!
    if (page === current) continue
    if (match.index > start) write(text.slice(start, match.index))
    write(match[0], page)
    start = match.index + match[0].length
  }
  if (start < text.length) write(text.slice(start))
}

export function cardLinks(current: Page | undefined, visit: (page: Page, opener: HTMLButtonElement) => void) {
  return (container: HTMLElement, text: string) => writeTerms(current, text,
    (value, page) => container.append(page ? pageLink(value, page, visit) : value))
}
