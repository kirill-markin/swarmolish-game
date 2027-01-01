import { lessonNames } from '../src/locale/en/menu.ts'
import { questIds } from '../src/quest-ids.ts'
import { count, type ProgressStep } from './overview.ts'

const journal = ['summon', 'draw', 'erase', 'capture', 'upgrade', 'closeUpgrades', 'selectFireball',
  'castFireball', 'pan', 'zoom', 'home', 'wizard', 'openJournal', 'starQuest', 'closeJournal'] as const

export const paths = {
  classic: ['summon', 'draw', 'erase', 'capture', 'upgrade', 'selectFireball', 'castFireball',
    'pan', 'zoom', 'home', 'wizard'],
  journal,
} as const

export function milestones(total: number) {
  const values = [1, 2, 3].filter(n => n <= total)
  for (let n = 5; n <= total; n *= 2) values.push(n)
  return values
}

function step(id: string, label: string): ProgressStep {
  return { id, label, eligible: 0, reached: 0, completed: 0, skipped: 0 }
}

export function progression(rows: Record<string, string | number | null>[]) {
  const opened = step('opened', 'Players with an ID')
  const lessons = new Map(journal.map(id => [id, step(id, id === 'summon' ? 'First summon' : lessonNames[id])]))
  const trained = step('trained', 'Onboarding complete')
  const missions = milestones(questIds.length).map(n => ({
    n, row: step('missions-' + n, n === 1 ? '1 mission completed' : n + ' missions completed'),
  }))
  const victory = step('victory', 'Game completed')
  for (const row of rows) {
    if (typeof row.edition !== 'string' || !Object.hasOwn(paths, row.edition)) throw new Error('Invalid progression edition')
    const path = paths[row.edition as keyof typeof paths]
    const players = count(row.players)
    const depth = count(row.depth)
    const skipped = count(row.skipped)
    const completed = count(row.missions)
    if (row.expanded !== 0 && row.expanded !== 1 || completed && depth !== path.length) {
      throw new Error('Invalid mission counts')
    }
    if (row.eligible !== 0 && row.eligible !== 1 || row.won !== 0 && row.won !== 1 ||
        row.won && (!row.eligible || !completed)) throw new Error('Invalid campaign victory counts')
    if (depth > path.length || skipped > 1) throw new Error('Invalid progression depth')
    opened.eligible += players
    opened.reached += players
    opened.completed += players
    path.forEach((id, i) => {
      const current = lessons.get(id)!
      current.eligible += players
      if (depth >= i) current.reached += players
      if (depth > i) current.completed += players
      if (depth === i && skipped) current.skipped += players
    })
    trained.eligible += players
    let reached = depth === path.length
    if (reached) {
      trained.reached += players
      trained.completed += players
    }
    for (const { n, row: milestone } of missions) {
      if (n > 1 && !row.expanded) break
      milestone.eligible += players
      if (reached) milestone.reached += players
      reached = completed >= n
      if (reached) milestone.completed += players
    }
    if (row.eligible) {
      victory.eligible += players
      if (completed) victory.reached += players
      if (row.won) victory.completed += players
    }
  }
  return [opened, ...lessons.values(), trained, ...missions.map(m => m.row), victory]
}
