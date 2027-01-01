import { lessonNames } from '../src/locale/en/menu.ts'
import { campaignQuests } from '../src/quests.ts'
import { count, type ProgressStep } from './overview.ts'

export const paths = {
  classic: ['summon', 'draw', 'erase', 'capture', 'upgrade', 'selectFireball', 'castFireball',
    'pan', 'zoom', 'home', 'wizard'],
  journal: ['summon', 'draw', 'erase', 'capture', 'upgrade', 'closeUpgrades', 'selectFireball',
    'castFireball', 'pan', 'zoom', 'home', 'wizard', 'openJournal', 'starQuest', 'closeJournal'],
} as const

export function milestones(total: number) {
  const values = [1, 2, 3, 5, 10, 15, 20, 30, 50]
  for (let scale = 100; scale <= total; scale *= 10) {
    for (const factor of [1, 2, 3, 5]) values.push(scale * factor)
  }
  return values.filter(n => n <= total)
}

function step(id: string, label: string): ProgressStep {
  return { id, label, eligible: 0, reached: 0, completed: 0, skipped: 0 }
}

export function progression(rows: Record<string, string | number | null>[]) {
  const opened = step('opened', 'Players with an ID')
  const steps = new Map(paths.journal.map(id => [id, step(id, id === 'summon' ? 'First summon' : lessonNames[id])]))
  const trained = step('trained', 'Onboarding complete')
  const missions = milestones(campaignQuests(false).length).map(n => ({
    n, row: step('missions-' + n, n === 1 ? '1 mission completed' : n + ' missions completed'),
  }))
  const victory = step('victory', 'Game completed')
  const lastMilestone = missions.at(-1)?.n ?? 0
  for (const row of rows) {
    if (typeof row.edition !== 'string' || !Object.hasOwn(paths, row.edition)) throw new Error('Invalid progression edition')
    const path = paths[row.edition as keyof typeof paths]
    const players = count(row.players)
    const depth = count(row.depth)
    const skipped = count(row.skipped)
    const completed = count(row.missions)
    const beforeWin = row.missions_before_win === null ? null : count(row.missions_before_win)
    if (row.eligible !== 0 && row.eligible !== 1 || beforeWin !== null && (!row.eligible || beforeWin > completed)) {
      throw new Error('Invalid campaign victory counts')
    }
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
    const finished = depth === path.length
    if (finished) {
      trained.reached += players
      trained.completed += players
    }
    let reached = finished
    for (const { n, row } of missions) {
      row.eligible += players
      if (reached) row.reached += players
      reached = finished && completed >= n
      if (reached) row.completed += players
    }
    if (row.eligible) {
      victory.eligible += players
      if (reached) victory.reached += players
      if (reached && beforeWin !== null && beforeWin >= lastMilestone) victory.completed += players
    }
  }
  return [opened, ...steps.values(), trained, ...missions.map(m => m.row), victory]
}
