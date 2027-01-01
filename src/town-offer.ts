import type { KingdomCast } from './input/hotbar-layout.ts'
import { conversionTicks, kingdomBlock, kingdomSpells, townGrowth, type KingdomAction, type KingdomState } from './kingdom.ts'
import * as text from './locale/en/kingdom.ts'
import { abilityLabels } from './locale/en/upgrades.ts'
import { stepMs } from './world-core.ts'

function reason(action: KingdomAction, state: KingdomState) {
  const block = kingdomBlock(action, state)
  switch (block) {
    case undefined: return
    case 'spell': return text.learn(abilityLabels[kingdomSpells[action.kind]].name)
    case 'cooldown': return text.cooldown(Math.ceil((state.conversionReady - state.tick) * stepMs / 1000))
    case 'faction': return text.unlock
    default: return text.blocked[block]
  }
}

export function townOffer(spell: KingdomCast, state: KingdomState, id: number) {
  const town = state.towns.find(t => t.id === id)
  const blocked = (hint: string) => ({ hint, actions: [] as KingdomAction[] })
  if (!state.capacity) return blocked(text.blocked.site)
  if (spell !== 'raiseSettlement' && !town) return blocked(text.needsTown)
  const offer = (hint: string, actions: KingdomAction[]) => {
    if (!actions.length) return blocked(text.unlock)
    const error = reason(actions[0], state)
    return error ? blocked(error) : { hint, actions }
  }
  switch (spell) {
    case 'raiseSettlement': {
      const current = town?.level ?? 0
      const next = townGrowth(current, state)
      if (!next) return blocked(text.blocked.cap)
      const choices = town ? [town.race] : state.races
      return offer(text.growth(current, next.level, next.cost), choices.map(race => ({ kind: 'raise', id, race })))
    }
    case 'capital':
      return town?.capital ? blocked(text.alreadyCapital) : offer(text.capitalBenefit, [{ kind: 'capital', id }])
    case 'teleport':
      return offer(text.teleport, [{ kind: 'teleport', id }])
    case 'alliance': {
      const allies = state.races.filter(race => race !== town?.race && race !== town?.ally)
      if (!allies.length && town?.ally) return blocked(text.alreadyAllied)
      return offer(text.allyBenefit, allies.map(race => ({ kind: 'ally', id, race })))
    }
    case 'transfiguration': {
      const hint = state.abilities.has('instantTransfiguration') ? text.instant : text.keepLevel(Math.round(conversionTicks * stepMs / 1000))
      return offer(hint, state.races.filter(race => race !== town?.race).map(race => ({ kind: 'convert', id, race })))
    }
    case 'divineConquest':
      return blocked(text.conquest)
  }
}

export function townPreview(spell: KingdomCast, state: KingdomState, id: number) {
  const { hint, actions } = townOffer(spell, state, id)
  return { hint, valid: actions.length > 0 }
}
