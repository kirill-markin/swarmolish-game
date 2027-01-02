import {
  campaignCodec, campaignVersion, invalidSave, InvalidCampaignSave, object, UnsupportedCampaignSave, whole,
  type CampaignProgress, type CampaignRecord,
} from './campaign-codec.ts'
import { legacyTotals, readTotals } from './stat-content.ts'
import { readCountry, readHorde, storeCountry, storeHorde } from './troop-storage.ts'
import type { Counts } from './battle-counts.ts'
import { isFreehandCount } from './freehand.ts'
import { migrateFireball, migrateLive, validateBattleHeader, type LiveBattle } from './live-save.ts'

export type SaveData = { campaign: CampaignProgress, live?: LiveBattle, totals: Counts, savedAt: number }
const version = 7
const maxFile = 16 * 1024 * 1024
const maxExpanded = 32 * 1024 * 1024
const arrays = { Uint8Array, Int8Array, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array }
const missing = Symbol()

function pack(key: string, value: unknown): unknown {
  if (value === undefined) return { $: 'undefined' }
  if (key === 'closest' && value === Infinity) return { $: 'unsearched' }
  if (Object.is(value, -0)) return { $: '-0' }
  if (value instanceof Map) return { $: 'map', data: [...value] }
  if (value instanceof Set) return { $: 'set', data: [...value] }
  if (ArrayBuffer.isView(value)) {
    // Preserve NaN sentinels in facing arrays and exact float bits in the simulation.
    const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
    let binary = ''
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
    return { $: value.constructor.name, data: btoa(binary) }
  }
  if (typeof value === 'number' && !Number.isFinite(value)) invalidSave('Cannot export a non-finite counter.')
  return value
}

function unpack(key: string, value: unknown): unknown {
  if (key === '__proto__' || key === 'constructor' || key === 'prototype' || typeof value === 'number' && !Number.isFinite(value)) {
    invalidSave('Invalid value in the save file.')
  }
  // Returning undefined directly from a JSON reviver would delete the entry, leaving sparse troop slots.
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) if (value[i] === missing) value[i] = undefined
  } else if (object(value)) {
    for (const name in value) if (value[name] === missing) value[name] = undefined
  }
  if (!object(value) || !Object.hasOwn(value, '$')) return value
  const { $: tag, data } = value
  if (tag === 'undefined') return missing
  if (tag === 'unsearched' && key === 'closest') return Infinity
  if (tag === '-0') return -0
  if (tag === 'map' && Array.isArray(data) && data.every(pair => Array.isArray(pair) && pair.length === 2)) {
    const result = new Map(data)
    if (result.size !== data.length) invalidSave('Duplicate entry in the save file.')
    return result
  }
  if (tag === 'set' && Array.isArray(data)) return new Set(data)
  if (typeof tag !== 'string' || !Object.hasOwn(arrays, tag) || typeof data !== 'string') invalidSave('Unknown save file entry.')
  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i)
  return new arrays[tag as keyof typeof arrays](bytes.buffer)
}

function storeLive({ country, erased, simulation }: LiveBattle) {
  // Settlement previews are rebuilt by the trial restore.
  const encounters = new Map(Array.from(simulation.encounters, ([id, battle]) => [id, storeHorde(battle)]))
  return { country: storeCountry(country), erased, simulation: { ...simulation, encounters, conditions: undefined } }
}

function readLive({ country, erased, simulation }: ReturnType<typeof storeLive>): LiveBattle {
  if (!(simulation?.encounters instanceof Map)) invalidSave('Missing battle districts.')
  const encounters = new Map(Array.from(simulation.encounters, ([id, battle]) => [id, readHorde(battle)]))
  return { country: readCountry(country), erased, simulation: { ...simulation, encounters, conditions: new Map() } }
}

export async function encodeSave(record: CampaignRecord, live: LiveBattle | undefined, totals: Counts, savedAt: number) {
  const { runId, revision, ...campaign } = campaignCodec.encode(record)
  const battles = live && storeLive(live)
  const data = new Blob([JSON.stringify({ game: 'swarmolish', version, savedAt, campaign, live: battles, totals: legacyTotals(totals) }, pack)])
  if (data.size > maxExpanded) invalidSave('The campaign is too large to export.')
  const file = await new Response(data.stream().pipeThrough(new CompressionStream('gzip'))).blob()
  if (file.size > maxFile) invalidSave('The campaign is too large to export.')
  return file
}

async function unpackFile(file: Blob): Promise<unknown> {
  if (file.size > maxFile) invalidSave('The save file exceeds 16 MiB.')
  const stream = file.stream().pipeThrough(new DecompressionStream('gzip'))
  let size = 0
  const limited = stream.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.length
      if (size > maxExpanded) invalidSave('The expanded save file exceeds 32 MiB.')
      controller.enqueue(chunk)
    },
  }))
  const bytes = await new Response(limited).arrayBuffer()
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes), unpack)
}

export async function decodeSave(file: Blob): Promise<SaveData> {
  const data = await unpackFile(file).catch(error => {
    if (error instanceof InvalidCampaignSave) throw error
    throw new InvalidCampaignSave('This file is damaged or is not a Swarmolish save.', { cause: error })
  })
  if (!object(data) || data.game !== 'swarmolish') invalidSave('Choose a Swarmolish save file.')
  if (whole(data.version, version + 1, Number.MAX_SAFE_INTEGER)) throw new UnsupportedCampaignSave()
  if (!whole(data.version, 1, version) || !whole(data.savedAt, 0, 8.64e15) || !object(data.campaign)) {
    invalidSave('Invalid save file header.')
  }
  const decoded = campaignCodec.decode({ ...data.campaign, runId: 'file', revision: 0 })
  if (data.campaign.version !== [5, 6, 7, 8, 8, 9, campaignVersion][data.version - 1]) invalidSave('Inconsistent save file versions.')
  const { runId, revision, ...campaign } = decoded.campaign
  if (data.campaign.wizard !== undefined && !campaign.wizard) invalidSave('Invalid wizard position.')
  if (!(data.totals instanceof Map) || data.totals.size > 4096) invalidSave('Invalid kingdom statistics.')
  for (const [name, count] of data.totals) {
    if (typeof name !== 'string' || !isFreehandCount(name) && !/^(summoned|hits|destroyed|fallen|killed):.{1,128}$/.test(name)
      || !whole(count, 0, Number.MAX_SAFE_INTEGER)) invalidSave('Invalid kingdom statistic.')
  }
  if (data.live !== undefined && !object(data.live)) invalidSave('Invalid battle data.')
  const live = data.live && data.version >= 5
    ? readLive(data.live as ReturnType<typeof storeLive>)
    : data.live as LiveBattle | undefined
  if (live && decoded.oldFireballRank) {
    validateBattleHeader(live)
    migrateFireball(live, decoded.oldFireballRank)
  }
  return {
    campaign, live: live && data.version === 1 ? migrateLive(live, campaign) : live,
    totals: readTotals(data.totals), savedAt: data.savedAt,
  }
}
