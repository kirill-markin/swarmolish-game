import type { Lesson } from '../../onboarding.ts'
import type { playerColors } from '../../content/player-palette.ts'
import { formatDate, formatNumber } from './format.ts'

export const sound = 'Sound'
export const volume = 'Sound effects'
export const ambience = 'Ambience'
export const music = 'Music'
export const regenerateMusic = 'Regenerate music'
export const volumeLevel = (percent: number) => `${formatNumber(percent)}%`
export const audioUnavailable = 'Audio unavailable'
export const playerColor = 'Player color'
export const colorNames: Record<keyof typeof playerColors, string> = {
  yellow: 'Yellow', amber: 'Amber', coral: 'Coral', pink: 'Pink', lilac: 'Lilac', violet: 'Violet',
  blue: 'Blue', sky: 'Sky blue', cyan: 'Cyan', mint: 'Mint', green: 'Green', lime: 'Lime',
}
export const graphics = 'Graphics'
export const numbers = 'Damage numbers'
export const effects = 'Visual effects'
export const temporarySettings = 'Settings will only apply to this session.'
export const checkpointFailed = 'Could not save your current battle. Check your browser’s site data settings.'
export const advanced = 'Advanced'
export const closeAdvanced = 'Close advanced settings'
export const onboardings = 'Onboardings'
export const lessonNames: Record<Lesson, string> = {
  draw: 'Draw a line of units',
  erase: 'Use Recall',
  capture: 'Capture a settlement',
  zoom: 'Zoom all the way out',
  home: 'Return home',
  wizard: 'Move your wizard',
  openJournal: 'Open the Journal',
  starQuest: 'Star a quest',
  closeJournal: 'Close the Journal',
  pan: 'Move the map',
  upgrade: 'Buy Fireball',
  closeUpgrades: 'Close the Journal after buying Fireball',
  selectFireball: 'Select Fireball',
  castFireball: 'Cast Fireball',
}

export const cancel = 'Cancel'
export const close = 'Close'
export const reset = 'Reset all progress'
export const resetTitle = 'Reset all progress?'
export const resetCampaign = 'This erases your upgrade points, unlocks, statistics and captured territory. You’ll start a new campaign with the tutorial and first battle.'
export const resetGame = 'This erases your upgrade points, unlocks, statistics and captured territory. You’ll start a new game.'
export const confirmReset = 'Erase and start over'
export const unavailable = 'Campaign storage is unavailable. Reload to try again.'
export const resetting = 'Resetting progress…'
export const resetConflict = 'Campaign data changed in another tab or was cleared. Reload before resetting.'
export const resetFailed = 'Campaign progress could not be erased. Try again.'

export const saveFile = 'Save file'
export const saveTools = 'save file tools'
export const exportButton = 'Export'
export const importButton = 'Import'
export const importTitle = 'Import save'
export const exportTitle = 'Export save'
export const checking = 'Checking file…'
export const preparing = 'Preparing save…'
export const replace = 'Replace save'
export const download = 'Download'
export const transferConflict = 'Progress changed in another tab. Reload and try again.'
export const storageFull = 'Browser storage is full. Free up some space and try again.'
export const statsUnavailable = 'Cannot read kingdom statistics. Check your browser’s site data settings.'
export const checkTimeout = 'Checking this save file took too long.'
export const checkerUnavailable = 'Cannot start the save checker. Reload the game and try again.'
export const transferFailed = 'Could not transfer progress. Try again.'
export const restoring = 'Restoring save…'
export const exportReady = 'Your campaign, troops, battles and statistics are ready. Import the file in another browser to continue playing there.'

export function importPreview(savedAt: number, settlements: number, points: number) {
  return [
    'This replaces your progress and statistics in this browser. The game will reload.',
    '',
    `Saved ${formatDate(savedAt)}`,
    `Settlements: ${formatNumber(settlements)} · Upgrade points: ${formatNumber(points)}`,
  ].join('\n')
}
