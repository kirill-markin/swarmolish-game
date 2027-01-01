import { lessonNames } from '../src/locale/en/menu.ts'
import { chapters as chapterNames } from '../src/locale/en/quests.ts'
import { chapterIds } from '../src/quest-ids.ts'
import { count, type ProgressStep } from './overview.ts'

const journal = ['summon', 'draw', 'erase', 'capture', 'upgrade', 'closeUpgrades', 'selectFireball',
  'castFireball', 'pan', 'zoom', 'home', 'wizard', 'openJournal', 'starQuest', 'closeJournal'] as const

export const paths = {
  classic: ['summon', 'draw', 'erase', 'capture', 'upgrade', 'selectFireball', 'castFireball',
    'pan', 'zoom', 'home', 'wizard', 'village'],
  journal: [...journal, 'village'],
  chapters: [...journal, ...chapterIds],
} as const

function step(id: string, label: string): ProgressStep {
  return { id, label, eligible: 0, reached: 0, completed: 0, skipped: 0 }
}

export function progression(rows: Record<string, string | number | null>[]) {
  const opened = step('opened', 'Players with an ID')
  const lessons = new Map(journal.map(id => [id, step(id, id === 'summon' ? 'First summon' : lessonNames[id])]))
  const trained = step('trained', 'Onboarding complete')
  const chapters = new Map(chapterIds.map((id, i) => [id, step('missions-' + (i + 1), `Chapter ${i + 1} · ${chapterNames[id]}`)]))
  const steps = new Map([...lessons, ...chapters])
  const victory = step('victory', 'Game completed')
  for (const row of rows) {
    if (typeof row.edition !== 'string' || !Object.hasOwn(paths, row.edition)) throw new Error('Invalid progression edition')
    const path = paths[row.edition as keyof typeof paths]
    const players = count(row.players)
    const depth = count(row.depth)
    const skipped = count(row.skipped)
    if (row.eligible !== 0 && row.eligible !== 1 || row.won !== 0 && row.won !== 1 ||
        row.won && (!row.eligible || depth !== path.length)) throw new Error('Invalid campaign victory counts')
    if (depth > path.length || skipped > 1) throw new Error('Invalid progression depth')
    opened.eligible += players
    opened.reached += players
    opened.completed += players
    path.forEach((id, i) => {
      const current = steps.get(id)!
      current.eligible += players
      if (depth >= i) current.reached += players
      if (depth > i) current.completed += players
      if (depth === i && skipped) current.skipped += players
    })
    trained.eligible += players
    if (depth >= path.indexOf('village')) {
      trained.reached += players
      trained.completed += players
    }
    if (row.eligible) {
      victory.eligible += players
      if (depth === path.length) victory.reached += players
      if (row.won) victory.completed += players
    }
  }
  return [opened, ...lessons.values(), trained, ...chapters.values(), victory]
}
