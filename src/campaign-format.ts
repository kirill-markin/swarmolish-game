import type { CampaignRecord } from './campaign-codec.ts'

export const arenaVersion = 11
export const campaignVersion = 7
export const catalogVersion = 5

export class InvalidCampaignSave extends Error {}
export class UnsupportedCampaignSave extends Error {
  constructor() {
    super('This campaign needs a newer game version. Update or reload the game to continue.')
  }
}

export function invalidSave(reason: string): never {
  throw new InvalidCampaignSave(reason)
}

export function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function whole(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

export function assertCompatible(value: unknown): void {
  if (!object(value)) return
  if (whole(value.version, campaignVersion + 1, Number.MAX_SAFE_INTEGER)
    || whole(value.catalogVersion, catalogVersion + 1, Number.MAX_SAFE_INTEGER)
    || (object(value.battleArena) && whole(value.battleArena.version, arenaVersion + 1, Number.MAX_SAFE_INTEGER))) {
    throw new UnsupportedCampaignSave()
  }
}

// The first transaction creates a campaign before any purchases or battles need encoding.
export function encodeHeader(campaign: CampaignRecord) {
  const { runId, revision, seed, layout, points, playerColor, openingMilestone, owned, lastVictory, battle, lineDrawn } = campaign
  return {
    version: campaignVersion, catalogVersion, runId, revision, seed, layout, points, playerColor, openingMilestone,
    ...(campaign.mode !== 'campaign' && { mode: campaign.mode }),
    owned, lastVictory, battle, lineDrawn,
  } as const
}
