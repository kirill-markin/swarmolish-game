import { moveToPoint, moveToPointEffect, recall, recallAll, recallAllEffect, recallEffect } from './locale/en/tools.ts'
import atlas from './generated/recall.webp.ts'

function icon(column: number) {
  return `<svg class="recall-icon" viewBox="${column} 0 1 1" overflow="hidden" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
    <image href="${atlas}" width="2" height="1"/>
  </svg>`
}

export const wizardActions = {
  eraser: {
    name: recall,
    effect: recallEffect,
    icon: icon(0),
  },
  recallAll: {
    name: recallAll,
    effect: recallAllEffect,
    icon: icon(1),
  },
  moveWizard: {
    name: moveToPoint,
    effect: moveToPointEffect,
    icon: `<svg viewBox="0 0 32 32" aria-hidden="true">
      <ellipse cx="16" cy="23" rx="13" ry="6.5" fill="#392031" stroke="#ffca4c" stroke-width="3"/>
      <path d="M12 2h8v10h6L16 23 6 12h6Z" fill="#fff2a6"/>
    </svg>`,
  },
}

export type WizardAction = keyof typeof wizardActions
