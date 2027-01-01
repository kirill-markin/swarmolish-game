import { recall, recallAll, recallAllEffect, recallEffect } from './locale/en/tools.ts'
import atlas from './generated/recall.webp.ts'

function icon(column: number) {
  return `<svg class="recall-icon" viewBox="${column} 0 1 1" overflow="hidden" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
    <image href="${atlas}" width="2" height="1"/>
  </svg>`
}

export const recallSkills = {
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
}
