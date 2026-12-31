import { skill, spell, train, type UpgradeTree } from './definition.ts'

export const army: UpgradeTree = {
  sites: [
    skill('shieldWall', [565, -420], [], [75, 255]),
    skill('siegecraft', [615, -220], [], [75, 255]),
    spell('haste', [650, 0], [], [75, 135, 225, 285]),
    skill('reserves', [615, 220], [], [105, 285]),
    skill('fireArrows', [565, 420], [], [105, 285]),

    train('shields', [965, -680], ['shieldWall'], [60, 240]),
    train('swords', [965, -475], ['shieldWall'], [90, 270]),
    skill('lastBlast', [1390, -855], ['shields', 'swords'], [60, 240]),
    skill('sappers', [1195, -340], ['siegecraft'], [90, 270]),
    spell('fury', [1060, -145], ['haste'], [45, 115, 200, 295]),
    spell('aegis', [1060, 145], ['haste'], [65, 160, 245, 315]),
    train('march', [1195, 340], ['reserves'], [90, 270]),
    train('longbows', [965, 475], ['fireArrows'], [90, 270]),
    train('volley', [965, 680], ['fireArrows'], [120, 300]),
    skill('deadeye', [1390, 855], ['volley', 'longbows'], [120, 300]),
    skill('multishot', [1390, 570], ['longbows'], [90, 270]),
  ],
  previews: [
    { name: 'Aftershock', icon: 'lastBlast', effect: 'Stun nearby defenders with a shock wave.',
      at: [1710, -655], from: ['lastBlast', 'sappers'], angles: [45, 105, 225, 300] },
    { name: 'Ash storm', icon: 'multishot', effect: 'Rain burning ash on defenders.',
      at: [1630, -320], from: ['sappers', 'fury'], angles: [45, 105, 225, 300] },
    { name: 'Fireball', icon: 'fireArrows', effect: 'Blast a target area with fire.',
      at: [1820, 0], from: ['fury', 'aegis'], angles: [45, 120, 240, 315] },
    { name: 'Rally', icon: 'reserves', effect: 'Call reinforcements to a wounded ally.',
      at: [1630, 320], from: ['aegis', 'march'], angles: [60, 135, 255, 315] },
    { name: 'Arrow storm', icon: 'multishot', effect: 'Rain arrows on a group of enemies.',
      at: [1710, 655], from: ['multishot', 'deadeye'], angles: [60, 135, 255, 315] },
  ],
}
