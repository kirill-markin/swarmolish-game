import { worldPoint } from '../fort.ts'
import type { Barriers } from './enclosures.ts'
import { baseDamage } from '../content/battle-rules.ts'
import type { Support } from '../content/buildings.ts'
import type { GuardSnapshot, Heal, Point, Repair, Site } from '../world.ts'
import type { BattleInput } from './battle-input.ts'
import { repairAmount, supportAt } from './support-rules.ts'

export function battleSupportingTower<K extends Support['kind']>(level: BattleInput, hp: readonly number[], kind: K, target: Point, eligible?: (index: number) => boolean) {
  return supportAt(level, hp, kind, target, i => !eligible || eligible(i) ? level.towerRules[i].support : undefined)
}

export function repairBuildings(level: BattleInput, buildings: readonly Site[], hp: number[], remaining: number[], tick: number): Repair[] {
  const repairs: Repair[] = []
  for (let target = 0; target < buildings.length; target++) {
    const { maxHp } = buildings[target]
    if (!hp[target] || hp[target] >= maxHp || !remaining[target]) continue
    const source = battleSupportingTower(level, hp, 'repair', buildings[target])
    if (!source) continue
    const { index: workshop, effect: repair } = source
    const pulse = Math.max(baseDamage, repairAmount(maxHp, repair.fraction))
    const amount = Math.min(pulse, repair.maxPerPulse, maxHp - hp[target], remaining[target])
    hp[target] += amount
    remaining[target] -= amount
    repairs.push({ workshop, target, tick })
  }
  return repairs
}

export function healGuards(level: BattleInput, hp: readonly number[], guards: readonly GuardSnapshot[],
  restore: (index: number, amount: number) => number, tick: number): Heal[] {
  const heals: Heal[] = []
  for (const [i, guard] of guards.entries()) {
    const { maxHp } = level.guards[i].creature.body
    if (!guard.hp || guard.hp >= maxHp) continue
    const source = battleSupportingTower(level, hp, 'heal', guard)
    if (source && restore(i, source.effect.amount)) heals.push({ hospital: source.index, guard: i, tick })
  }
  return heals
}

export type RepairJob = {
  site: Site
  index: number
  hp: number[]
  budget: number[]
  radius: number
  faces?: Point[]
}

export function civilianRepairs(level: BattleInput, buildings: readonly Site[], hp: number[], budget: number[], barriers: Barriers) {
  const sectionBudget = barriers.sections.map(w => Math.ceil(w.maxHp / 4))
  const jobs: RepairJob[] = []

  function damaged(job: RepairJob) {
    const { hp, index, budget, site } = job
    return hp[index] > 0 && hp[index] < site.maxHp && budget[index] > 0
      && (!job.faces || barriers.solid(index))
  }

  function jobAt(slot: number): RepairJob {
    if (slot < hp.length) return { site: buildings[slot], index: slot, hp, budget, radius: level.sites[slot].radius }
    const index = slot - hp.length
    const wall = barriers.sections[index]
    // Aim just outside each solid face. A line to the center would hit the section itself.
    const faces = [-1, 1].map(sign => {
      const offset = sign * (wall.geometry.thickness / 2 + .5)
      return worldPoint(wall, wall.x + (wall.vertical ? offset : 0), wall.y + (wall.vertical ? 0 : offset), wall.geometry)
    })
    return { site: wall, index, hp: barriers.hp, budget: sectionBudget, radius: 0, faces }
  }

  // One shared work list per settlement. Keep claims stable while workers travel.
  function refresh() {
    for (let i = jobs.length - 1; i >= 0; i--) {
      if (!damaged(jobs[i])) jobs.splice(i, 1)
    }
    const listed = new Set(jobs.map(job => job.site))
    for (let i = 0; i < hp.length; i++) {
      if (!hp[i] || hp[i] >= buildings[i].maxHp || !budget[i] || listed.has(buildings[i])) continue
      jobs.push(jobAt(i))
    }
    for (let i = 0; i < barriers.hp.length; i++) {
      const wall = barriers.sections[i]
      if (!barriers.solid(i) || barriers.hp[i] >= wall.maxHp || !sectionBudget[i] || listed.has(wall)) continue
      jobs.push(jobAt(hp.length + i))
    }
  }

  function next(cursor: number) {
    if (jobs.length) return jobs[cursor % jobs.length]
  }

  function pulse(job: RepairJob, repairs: readonly Repair[]) {
    const { index, site } = job
    if (!damaged(job) || (job.hp === hp && repairs.some(r => r.target === index))) return
    const amount = Math.min(Math.ceil(site.maxHp / 100), job.budget[index], site.maxHp - job.hp[index])
    job.hp[index] += amount
    job.budget[index] -= amount
  }

  function save() {
    const spent: number[] = []
    for (const [i, remaining] of sectionBudget.entries()) {
      if (remaining !== Math.ceil(barriers.sections[i].maxHp / 4)) spent.push(i, remaining)
    }
    return { spent, jobs: jobs.map(job => job.hp === hp ? job.index : hp.length + job.index) }
  }

  function restore(saved: ReturnType<typeof save>) {
    for (let i = 0; i < saved.spent.length; i += 2) {
      const index = saved.spent[i], remaining = saved.spent[i + 1]
      if (!(remaining >= 0 && remaining <= sectionBudget[index])) throw new RangeError('Invalid saved wall repair budget.')
      sectionBudget[index] = remaining
    }
    for (const slot of saved.jobs) {
      if (!Number.isInteger(slot) || slot < 0 || slot >= hp.length + barriers.hp.length) throw new RangeError('Invalid saved repair job.')
      jobs.push(jobAt(slot))
    }
  }

  return { refresh, next, damaged, pulse, save, restore, jobs }
}
