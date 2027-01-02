import { categoryOrder, groups, type Category, type Group } from '../src/bestiary.ts'
import type { Entry } from '../src/bestiary-icon.ts'
import type { Page } from '../src/bestiary-pages.ts'
import { writeTerms } from '../src/bestiary-terms.ts'
import { unitFor, type UnitDefinition } from '../src/content/units.ts'
import type { Row } from '../src/handbook-damage.ts'
import { unitName } from '../src/locale/en/units.ts'
import { categories, sections } from '../src/locale/en/bestiary.ts'
import { targets } from '../src/locale/en/handbook.ts'
import * as facts from '../src/locale/en/handbook-facts.ts'
import { bestiary as book } from '../src/locale/en/journal.ts'
import { baseStats, guides, intro } from '../src/locale/en/public-bestiary.ts'
import { unitRole } from '../src/locale/en/recruits.ts'
import { comingSoon, rank, title as training } from '../src/locale/en/upgrades.ts'
import { website } from '../src/platforms.ts'
import { armyFor, impReward } from '../src/progression.ts'
import { upgrades } from '../src/progression-labels.ts'
import { figure, picture, symbol } from './bestiary-art.ts'
import { escapeHtml as escape, siteName } from './html.ts'

const root = '/bestiary/'
const sectionPath = (category: Category) => root + category + '/'
const entryPath = (category: Category, name: string) =>
  sectionPath(category) + name.toLowerCase().replaceAll('’', '').replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')

function breadcrumbs(...trail: [name: string, path: string][]) {
  const items = [[siteName, '/'], [book, root], ...trail]
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], index) => ({
      '@type': 'ListItem', position: index + 1, name, item: website + path,
    })),
  }
}

export function creatureFigure(troop: UnitDefinition) {
  return { path: entryPath('creatures', unitName(troop)), figure: figure(troop) }
}

function trainingRows(entry: Entry): Row[] {
  const { figure, page } = entry
  const prefix = figure ? `${figure.race}.${unitFor(figure.race, figure.id).art}.`
    : page.startsWith('spell:') ? page.slice(6) + '.' : undefined
  if (!prefix) return []
  return Object.values(upgrades).filter(item => item.key.startsWith(prefix) && item.key !== prefix + 'limit')
    .map(item => ['training', item.ranked ? rank(item.name, item.step) : item.name, item.effect])
}

function content(entry: Entry, linked: (text: string) => string) {
  function block(title: string, rows: readonly Row[] | undefined) {
    if (!rows?.length) return ''
    return `<section>${title ? `<h2>${escape(title)}</h2>` : ''}<dl>${rows.map(([icon, label, value, hint, tone]) => {
      const term = `<span aria-hidden="true">${symbol(icon)}</span><span>${linked(label)}</span>`
      const meaning = `<dd${tone ? ` class="book-${tone}"` : ''}>${linked(value)}</dd>`
      const note = hint && hint !== label && hint !== value ? `<dd class="book-note">${linked(hint)}</dd>` : ''
      return `<div><dt>${term}</dt>${meaning}${note}</div>`
    }).join('')}</dl></section>`
  }

  return block(baseStats, entry.statsRows) + block(facts.details, [...(entry.priority ?? []), ...entry.rows])
    + block(entry.figure ? facts.direct : targets, entry.hits)
    + (entry.examples?.length ? `<details><summary>${escape(facts.damageExamples)}</summary>${block('', entry.examples)}</details>` : '')
    + block(facts.incoming, entry.defenses) + block(training, trainingRows(entry))
}

export async function bestiary() {
  const army = armyFor([impReward])
  const chapters = categoryOrder.map(category => ({ category, groups: groups(category, army) }))
  const paths = new Map<Page, string>()
  const icons = new Map<Page, string>()
  for (const chapter of chapters) {
    for (const entry of chapter.groups.flatMap(group => group.cards)) {
      if (!entry.page.startsWith('faction:') || entry.faction) paths.set(entry.page, entryPath(chapter.category, entry.name))
      icons.set(entry.page, await picture(entry, 'small'))
    }
  }

  function path(page: Page) {
    const url = paths.get(page)
    if (!url) throw new RangeError(`Missing public Bestiary page: ${page}`)
    return url
  }

  function nav(current?: Category) {
    const tab = (url: string, text: string, active: boolean) =>
      `<a href="${url}"${active ? ' aria-current="true"' : ''}>${escape(text)}</a>`
    return `<nav aria-label="${escape(sections)}">${tab(root, book, !current)}${categoryOrder.map(category =>
      tab(sectionPath(category), categories[category], current === category)).join('')}</nav>`
  }

  function list(group: Group, heading: 'h2' | 'h3', current?: Page) {
    const title = group.page ? `<a href="${path(group.page)}">${escape(group.title)}</a>` : escape(group.title)
    const cards = group.cards.map(({ page, name }) => {
      const label = `<span aria-hidden="true">${icons.get(page)}</span>${escape(name)}`
      if (!paths.has(page)) return `<li><span>${label} · ${escape(comingSoon)}</span></li>`
      return `<li><a href="${path(page)}"${page === current ? ' aria-current="page"' : ''}>${label}</a></li>`
    })
    return `<section class="book-list"><${heading}>${title}</${heading}><ul>${cards.join('')}</ul></section>`
  }

  async function article(entry: Entry, category: Category, group: Group) {
    const linked = (text: string) => {
      let html = ''
      writeTerms(entry.page, text, (term, page) => {
        html += page ? `<a href="${path(page)}">${escape(term)}</a>` : escape(term)
      })
      return html
    }
    const role = entry.figure ? ' · ' + escape(unitRole(unitFor(entry.figure.race, entry.figure.id).contentId)) : ''
    const label = group.page ? linked(group.title) : escape(group.title)
    const roster = entry.faction ? chapters.map(chapter => {
      const members = chapter.groups.find(group => group.page === entry.page)
      return members ? list({ title: categories[chapter.category], cards: members.cards }, 'h2') : ''
    }).join('') : ''
    return `<main class="site-width book">${nav(category)}
      <div class="book-spread">
        <article>
          <div class="book-lead">
            <div class="book-art" aria-hidden="true">${await picture(entry, 'large')}</div>
            <div><p class="book-label">${label}${role}</p><h1>${escape(entry.name)}</h1>
              <p>${linked(entry.description)}</p></div>
          </div>
          ${content(entry, linked)}${roster}
        </article>
        <aside>${list(group, 'h2', entry.page)}</aside>
      </div>
    </main>`
  }

  const pages = []
  const index = []
  for (const chapter of chapters) {
    const { category, groups } = chapter
    const name = categories[category]
    const section = sectionPath(category)
    const links = (heading: 'h2' | 'h3') => groups.map(group => list(group, heading)).join('')
    index.push(`<section><h2><a href="${section}">${escape(name)} →</a></h2>${links('h3')}</section>`)
    pages.push({
      path: section, title: `${name} · ${book}`, description: guides[category],
      schema: breadcrumbs([name, section]),
      body: `<main class="site-width book">${nav(category)}<h1>${escape(name)}</h1>
        <p>${escape(guides[category])}</p>${links('h2')}</main>`,
    })
    for (const group of groups) {
      for (const entry of group.cards) {
        const url = paths.get(entry.page)
        if (!url) continue
        pages.push({
          path: url, title: `${entry.name} · ${name} · ${book}`,
          schema: breadcrumbs([name, section], [entry.name, url]),
          description: `${entry.name} · ${group.title}. ${entry.description}`,
          body: await article(entry, category, group),
        })
      }
    }
  }
  pages.unshift({
    path: root, title: book, description: intro, schema: breadcrumbs(),
    body: `<main class="site-width book"><h1>${book}</h1><p>${escape(intro)}</p>${nav()}${index.join('')}</main>`,
  })
  return pages
}
