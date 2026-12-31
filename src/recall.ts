import atlas from './generated/recall.webp.ts'

function icon(column: number) {
  return `<svg class="recall-icon" viewBox="${column} 0 1 1" overflow="hidden" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
    <image href="${atlas}" width="2" height="1"/>
  </svg>`
}

export const recallSkills = {
  eraser: {
    name: 'Recall',
    effect: 'Drag over your troops to recall them.',
    icon: icon(0),
  },
  recallAll: {
    name: 'Recall All',
    effect: 'Instantly recall all your troops, even off screen. Keep your selected brush.',
    icon: icon(1),
  },
}
