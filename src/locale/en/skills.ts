export const assignShortcut = 'Drag an icon to a shortcut. Drag it off the bar to clear it.'
export const activeSkillsTitle = 'Active skills'
export const passiveSkillsTitle = 'Passive skills'
export const passiveDescription = 'Always active. No shortcut needed.'
export const conquestDisabled = 'Off'
export const castSpell = 'Cast'
export const learnMap = 'Finish the map lessons to use this spell.'
export const cancelSpell = 'Cancel spell'
export const outOfRange = 'Out of range · Move closer'
export const permanentImpact = 'Permanent impact · Allies at risk'
export const volleyMode = 'Aim three smaller impacts'
export const singleMode = 'Aim one large impact'
export const ringImpact = 'Outer ring consumes troops · Allies at risk'
export const volleyTarget = (next: number) => `Choose target ${next} of 3`
export const surveyingImpact = 'Checking settlements…'
export const impactReward = (warning: string, points: number) =>
  `${warning} · +${points} ${points === 1 ? 'point' : 'points'} for razed sites`
export const lakeImpact = (count: number) => `Permanent lake · ${count} ${count === 1 ? 'settlement' : 'settlements'} · Allies at risk`
export const chooseSite = 'Choose impact site'
export const chooseEnd = 'Choose the end point'
export const drawPath = 'Draw a path or tap twice'
export const releaseSpell = 'Release to cast'
export const chooseTarget = 'Choose a target'

export function spellEffect(effect: string, duration: number, cooldown: number) {
  const timing = duration ? `${duration}s · ` : ''
  return `${effect} ${timing}${cooldown}s cooldown`
}
