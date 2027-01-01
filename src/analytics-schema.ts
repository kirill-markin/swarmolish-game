type Check<T> = (value: unknown) => value is T
type Fields = Record<string, Check<unknown>>
type Values<T extends Fields> = { [K in keyof T]: T[K] extends Check<infer V> ? V : never }

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const integer = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0
const flag = (v: unknown): v is boolean => typeof v === 'boolean'
const matches = (pattern: RegExp): Check<string> => (v): v is string => typeof v === 'string' && pattern.test(v)
const oneOf = <const T extends string>(...options: T[]): Check<T> =>
  (v): v is T => typeof v === 'string' && options.includes(v as T)
const uuid = matches(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/)
const counts = (v: unknown): v is Record<string, number> => {
  if (!object(v)) return false
  const entries = Object.entries(v)
  return entries.length > 0 && entries.length <= 12 && entries.every(([key, n]) =>
    /^(summoned|fallen|hits|killed|destroyed):[A-Za-z0-9 ’'-]{1,48}$/.test(key) && integer(n) && n > 0)
}

const legacyEnvelope = {
  schema_version: (v: unknown): v is 1 | 2 => v === 1 || v === 2,
  event_id: uuid, player_id: uuid, session_id: uuid,
  campaign_id: uuid,
  occurred_at: integer,
  platform: oneOf('website', 'itch'),
  game_version: matches(/^(?:[0-9a-f]{7,40}|source)$/),
  device: oneOf('mobile', 'tablet', 'desktop'),
  source: matches(/^[a-z0-9_-]{1,40}$/),
}

const envelope = {
  ...legacyEnvelope,
  schema_version: (v: unknown): v is 3 => v === 3,
  collection_mode: oneOf('explicit', 'automatic'),
}

// The same definitions type game calls and validate untrusted JSON in the Worker.
const events = {
  game_opened: { returning: flag, imported: flag },
  game_ready: { loadMs: integer },
  army_drawn: {},
  building_destroyed: {},
  lesson_completed: { lesson: oneOf('draw', 'erase', 'capture', 'upgrade', 'selectFireball', 'castFireball',
    'pan', 'zoom', 'home', 'wizard', 'village') },
  settlement_captured: { site: integer, kind: matches(/^(Farmstead|Village|Town|City|Castle|Stronghold|Fortress|Citadel|Metropolis|Outpost)$/),
    difficulty: integer, points: integer, balance: integer },
  upgrade_purchased: { kind: oneOf('unit', 'ability', 'training', 'spell'), reward: matches(/^[A-Za-z0-9.-]{1,72}$/), cost: integer },
  spell_cast: { spell: matches(/^[a-zA-Z]{1,32}$/) },
  wizard_died: { owned: integer },
  combat_totals: { counts },
  performance_sample: { fps: integer, frames: integer, elapsedMs: integer },
  play_time: { activeMs: integer },
  audio_changed: { kind: oneOf('effects', 'ambience', 'music'), percent: (v: unknown): v is number => integer(v) && v <= 100 },
  music_regenerated: {},
  game_paused: {},
  game_resumed: {},
  game_error: { kind: oneOf('load', 'save', 'render', 'worker', 'runtime', 'import', 'export') },
  save_imported: {},
  save_exported: {},
}

export type EventName = keyof typeof events
type Payloads = {
  [K in EventName]: keyof typeof events[K] extends never ? Record<string, never> : Values<typeof events[K]>
}
export type TrackArgs = { [K in EventName]: [K, Payloads[K]] }[EventName]
export type EventContext = Omit<Values<typeof envelope>, 'event_id' | 'occurred_at'>
export type AnalyticsEvent = (Values<typeof envelope> | Values<typeof legacyEnvelope>) & {
  [K in EventName]: { event_type: K, properties: Payloads[K] }
}[EventName]

function validFields(value: Record<string, unknown>, fields: Fields, extra: number) {
  return Object.keys(value).length === Object.keys(fields).length + extra
    && Object.entries(fields).every(([key, check]) => Object.hasOwn(value, key) && check(value[key]))
}

export function parseBatch(value: unknown): AnalyticsEvent[] {
  const now = Date.now()
  if (!Array.isArray(value) || !value.length || value.length > 20) throw new Error('Invalid batch size')
  for (const item of value) {
    if (!object(item) || !validFields(item, item.schema_version === 3 ? envelope : legacyEnvelope, 2)
      || typeof item.occurred_at !== 'number' || item.occurred_at < now - 86_400_000 || item.occurred_at > now + 60_000
      || typeof item.event_type !== 'string' || !Object.hasOwn(events, item.event_type)
      || !object(item.properties) || !validFields(item.properties, events[item.event_type as EventName], 0)) {
      throw new Error('Invalid game event')
    }
  }
  return value
}
