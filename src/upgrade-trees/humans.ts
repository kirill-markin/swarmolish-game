import { recruit, type UpgradeTree } from './definition.ts'

export const humans: UpgradeTree = {
  sites: [
    recruit('worker', [388, 0], [], [90, 135, 210, 270]),
    recruit('infantry', [690, -310], ['worker'], [180, 225, 270, 315]),
    recruit('archer', [716, 310], ['worker'], [90, 180, 255, 335]),

    recruit('medic', [975, -298], ['infantry'], [135, 205, 285, 315]),
    recruit('infantryVeteran', [1220, -582], ['infantry'], [15, 90, 180, 270]),
    recruit('greatsword', [1350, -316], ['infantryVeteran', 'medic'], [15, 75, 155, 270]),
    recruit('infantryElite', [1550, -620], ['infantryVeteran', 'greatsword'], [0, 90, 195, 270]),
    recruit('greatswordVeteran', [1725, -373], ['greatsword', 'infantryElite'], [0, 90, 195, 300]),
    recruit('greatswordElite', [1760, -827], ['greatswordVeteran'], [0, 120, 150, 300], [60, 240]),

    recruit('fast', [997, 282], ['archer'], [45, 155, 240, 270]),
    recruit('archerVeteran', [1220, 562], ['archer'], [45, 135, 225, 315]),
    recruit('engineer', [1350, 316], ['archerVeteran', 'fast'], [30, 135, 205, 345]),
    recruit('archerElite', [1550, 620], ['archerVeteran', 'engineer'], [0, 90, 170, 270]),
    recruit('flier', [1725, 373], ['engineer', 'archerElite'], [0, 105, 165, 255]),
    recruit('legendary', [1760, 827], ['flier'], [0, 60, 210, 240], [120, 300]),
  ],
  previews: [],
}
