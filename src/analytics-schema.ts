import { playerColors } from './content/player-palette.ts'
import { journalTabs } from './journal-tabs.ts'
import { isQuestId } from './quest-ids.ts'
import { isFreehandCount } from './freehand.ts'

type Check<T> = (value: unknown) => value is T
type Fields = Record<string, Check<unknown>>
type Values<T extends Fields> = { [K in keyof T]: T[K] extends Check<infer V> ? V : never }

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const integer = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0
const positive = (v: unknown): v is number => integer(v) && v > 0
const flag = (v: unknown): v is boolean => typeof v === 'boolean'
const matches = (pattern: RegExp): Check<string> => (v): v is string => typeof v === 'string' && pattern.test(v)
const oneOf = <const T extends string>(...options: T[]): Check<T> =>
  (v): v is T => typeof v === 'string' && options.includes(v as T)
const uuid = matches(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/)
function counters(key: (name: string) => boolean): Check<Record<string, number>> {
  return (v): v is Record<string, number> => {
    if (!object(v)) return false
    const entries = Object.entries(v)
    return entries.length > 0 && entries.length <= 12 && entries.every(([name, n]) => key(name) && positive(n))
  }
}
const combatKey = matches(/^(summoned|fallen|hits|killed|destroyed):[A-Za-z0-9 ’'-]{1,48}$/)
const counts = counters(combatKey)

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

const v3Envelope = {
  ...legacyEnvelope,
  schema_version: (v: unknown): v is 3 => v === 3,
  collection_mode: oneOf('explicit', 'automatic'),
}

const v4Envelope = {
  ...v3Envelope,
  schema_version: (v: unknown): v is 4 => v === 4,
  is_test: flag,
  event_seq: positive,
}

const v5Envelope = {
  ...v4Envelope,
  schema_version: (v: unknown): v is 5 => v === 5,
}

const v6Envelope = {
  ...v5Envelope,
  schema_version: (v: unknown): v is 6 => v === 6,
  is_debug: flag,
}

const v7Envelope = {
  ...v6Envelope,
  schema_version: (v: unknown): v is 7 => v === 7,
}

const v8Envelope = {
  ...v7Envelope,
  schema_version: (v: unknown): v is 8 => v === 8,
}

const v9Envelope = {
  ...v8Envelope,
  schema_version: (v: unknown): v is 9 => v === 9,
}

const v10Envelope = {
  ...v9Envelope,
  schema_version: (v: unknown): v is 10 => v === 10,
}

const v11Envelope = {
  ...v10Envelope,
  schema_version: (v: unknown): v is 11 => v === 11,
}

const v12Envelope = {
  ...v11Envelope,
  schema_version: (v: unknown): v is 12 => v === 12,
}

const envelope = {
  ...v12Envelope,
  schema_version: (v: unknown): v is 13 => v === 13,
}

const legacyLessons = ['draw', 'erase', 'capture', 'upgrade', 'selectFireball', 'castFireball',
  'pan', 'zoom', 'home', 'wizard', 'village'] as const
const lessons = [...legacyLessons, 'closeUpgrades', 'openJournal', 'starQuest', 'closeJournal'] as const
const lesson = oneOf(...lessons)
const menus = ['settings', 'kingdom', 'upgrades', 'handbook', 'army', 'journal'] as const
const menu = oneOf(...menus)
const screens = [...menus, 'bestiary', 'battle', 'overview', 'paused', 'defeat', 'loading'] as const
const pauses = ['manual', 'background', 'menu', 'transition', 'defeat', 'welcome', 'other'] as const
const selectors = ['hotbar', 'keyboard', 'picker', 'map'] as const
const quest = oneOf('village')
const settlement = {
  site: integer, kind: matches(/^(Farmstead|Village|Town|City|Castle|Stronghold|Fortress|Citadel|Metropolis|Outpost)$/),
  difficulty: integer,
}

// The same definitions type game calls and validate untrusted JSON in the Worker.
const legacyEvents = {
  game_opened: { returning: flag, imported: flag },
  game_ready: { loadMs: integer },
  army_drawn: {},
  building_destroyed: {},
  lesson_completed: { lesson: oneOf(...legacyLessons) },
  settlement_captured: { ...settlement, points: integer, balance: integer },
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

const v4Events = {
  ...legacyEvents,
  game_paused: { reason: oneOf(...pauses, 'overview') },
  campaign_reset: { reason: oneOf('settings', 'defeat') },
  lesson_started: { lesson },
  lesson_skipped: { lesson },
  lesson_completed: { lesson },
  menu_opened: { menu },
  journal_tab_selected: { tab: oneOf('quests', 'bestiary') },
  bestiary_category_selected: { category: oneOf('creatures', 'spells', 'buildings', 'settlements', 'materials', 'basics') },
  quest_tracking_changed: { quest, starred: flag },
  quest_completed: { quest },
  troops_erased: { count: positive },
  session_backgrounded: {},
  camera_activity: { pans: integer, zooms: integer, overviewEntries: integer },
  settlement_attempt_started: settlement,
  settlement_attempt_ended: { site: integer, outcome: oneOf('victory', 'retreat') },
}

const v5Events = {
  ...v4Events,
  performance_sample: { ...v4Events.performance_sample, slowFrames: integer, maxFrameMs: integer },
  session_foregrounded: {},
  menu_closed: { menu, focusedMs: integer },
  quest_target_focused: { quest },
  session_activity: { focusedMs: integer, interfaceMs: integer, idleMs: integer },
  lesson_timing: { lesson, focusedMs: integer, otherScreenMs: integer, idleMs: integer },
  session_snapshot: { screen: oneOf(...screens), lesson: oneOf(...lessons, 'none'), owned: integer, points: integer, questTracked: flag },
  settlement_progress: { site: integer, buildingsLeft: integer, buildingsTotal: integer, defendersLeft: integer },
}

const v6Events = {
  ...v5Events,
  journal_tab_selected: { tab: oneOf(...journalTabs) },
  debug_opened: {},
  debug_closed: {},
  debug_collapsed: {},
  debug_expanded: {},
}

const actions = ['wizard:requested', 'wizard:unreachable', 'wizard:limit', 'spell:range',
  'spell:cooldown', 'spell:zoom', 'spell:locked', 'spell:loading', 'upgrade:funds'] as const
const action = oneOf(...actions)
const v7LastActions = [...actions, 'none', 'draw', 'camera', 'erase', 'menu_opened', 'tool_selected',
  'spell_cast', 'upgrade_purchased', 'wizard_order', 'quest_tracking_changed', 'quest_target_focused',
  'journal_tab_selected', 'bestiary_category_selected', 'save_imported', 'save_exported', 'campaign_reset'] as const
const v8LastActions = [...v7LastActions, 'brush_width_changed', 'armageddon_mode_changed',
  'kingdom_action', 'settlement_focused'] as const
const v9LastActions = [...v8LastActions, 'campaign_continued', 'conquest_faction_changed'] as const
export const isLastAction = oneOf(...v9LastActions, 'upgrade_goal_changed', 'upgrade_goal_focused', 'bestiary_navigation')
export type Action = typeof actions[number]
export type LastAction = typeof isLastAction extends Check<infer V> ? V : never
const tag = matches(/^[a-z0-9_-]{0,40}$/)
const factions = ['demons', 'humans'] as const
const faction = oneOf(...factions)
const opening = { ...legacyEvents.game_opened, medium: tag, campaign: tag, content: tag }
const combatStat = (key: string) => combatKey(key) || /^(damage|kills):[A-Za-z0-9 ’'-]{1,48}$/.test(key)
const v7Events = {
  ...v6Events,
  game_opened: { ...opening, faction },
  session_snapshot: { ...v5Events.session_snapshot, lastAction: oneOf(...v7LastActions) },
  upgrade_purchased: { ...legacyEvents.upgrade_purchased, balance: integer },
  combat_totals: { counts: counters(combatStat) },
  action_totals: { counts: counters(action) },
  brush_totals: { attempts: positive, durationMs: integer, summoned: integer, empty: integer,
    range: integer, cap: integer, cooldown: integer },
  tool_selected: { tool: matches(/^(?:unit:[0-9]{1,8}|[a-z][A-Za-z0-9]{0,31})$/), via: oneOf(...selectors) },
  wizard_order: { outcome: oneOf('accepted', 'added', 'replaced', 'reached', 'cancelled') },
  control_used: { method: oneOf('keyboard', 'mouse', 'pen', 'touch') },
}

const impacts = (v: unknown): v is 1 | 3 => v === 1 || v === 3
const v8Events = {
  ...v7Events,
  game_opened: opening,
  session_snapshot: { ...v5Events.session_snapshot, lastAction: oneOf(...v8LastActions) },
  kingdom_action: { kind: oneOf('found', 'raise', 'convert', 'teleport'), site: integer, faction,
    level: positive, cost: integer, balance: integer },
  settlement_focused: { site: integer },
  brush_width_changed: { rows: (v: unknown): v is 1 | 3 | 7 | 15 => v === 1 || v === 3 || v === 7 || v === 15 },
  armageddon_mode_changed: { impacts },
  armageddon_cast: { impacts },
}

const v9Events = {
  ...v8Events,
  kingdom_action: { ...v8Events.kingdom_action,
    kind: oneOf('found', 'raise', 'convert', 'teleport', 'capital', 'ally', 'autoFound', 'secondLife') },
  conquest_faction_changed: { faction: oneOf(...factions, 'off') },
  campaign_completed: { settlements: positive },
  campaign_continued: {},
  campaign_reset: { reason: oneOf('settings', 'defeat', 'victory') },
  game_paused: { reason: oneOf(...pauses, 'overview', 'victory') },
  session_snapshot: { ...v8Events.session_snapshot, screen: oneOf(...screens, 'victory'), lastAction: oneOf(...v9LastActions) },
}

const v10Events = {
  ...v9Events,
  quest_tracking_changed: { quest: isQuestId, starred: flag },
  quest_completed: { quest: isQuestId, points: integer, balance: integer },
  quest_target_focused: { quest: isQuestId },
}

export const isException = oneOf('Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError',
  'URIError', 'AggregateError', 'EvalError', 'AbortError', 'QuotaExceededError', 'InvalidStateError',
  'SecurityError', 'DataCloneError', 'NetworkError', 'NotSupportedError', 'Other')
export type GameErrorKind = Values<typeof legacyEvents.game_error>['kind']
export type Frame = { file: string, line: number, column: number }
export function isFrame(value: unknown): value is Frame {
  return object(value) && Object.keys(value).length === 3 && typeof value.file === 'string'
    && /^[a-zA-Z0-9][\w.-]{0,62}-[\w-]{8}\.js$/.test(value.file)
    && positive(value.line) && positive(value.column)
}
const v11Events = {
  ...v10Events,
  game_error: {
    ...legacyEvents.game_error,
    exception: isException,
    stage: oneOf('entry', 'startup', 'play'),
    browser: oneOf('Chrome', 'Edge', 'Firefox', 'Safari', 'Other'),
    os: oneOf('Windows', 'macOS', 'iOS', 'Android', 'Linux', 'Other'),
    frames: (v: unknown): v is Frame[] => Array.isArray(v) && v.length <= 5 && v.every(isFrame),
    lastAction: v9Events.session_snapshot.lastAction,
  },
}
export type Diagnostic = Values<typeof events.game_error>
const activeMenu = oneOf(...menus, 'kingdomCast')
const v12Events = {
  ...v11Events,
  combat_totals: { counts: counters(key => combatStat(key) || isFreehandCount(key)) },
  player_color_changed: { color: (v: unknown): v is keyof typeof playerColors => typeof v === 'string' && Object.hasOwn(playerColors, v) },
  upgrade_goal_changed: { reward: legacyEvents.upgrade_purchased.reward, starred: flag },
  upgrade_goal_focused: { reward: legacyEvents.upgrade_purchased.reward },
  bestiary_navigation: {
    via: oneOf('link', 'back'),
    destination: oneOf('handbook', 'basics', 'creatures', 'buildings', 'settlements', 'spells'),
  },
  tool_selected: { ...v11Events.tool_selected, via: oneOf(...selectors, 'journal') },
  menu_opened: { menu: activeMenu },
  menu_closed: { menu: activeMenu, focusedMs: integer },
  session_snapshot: { ...v11Events.session_snapshot, screen: oneOf(...screens, 'victory', 'kingdomCast'), lastAction: isLastAction },
  game_error: { ...v11Events.game_error, lastAction: isLastAction },
  game_paused: { reason: oneOf(...pauses, 'victory') },
}

const page = oneOf('landing', 'bestiary')
const events = {
  ...v12Events,
  site_view: { page, medium: tag, campaign: tag, content: tag },
  site_play: { page },
  game_opened: { ...opening, playClick: (v: unknown): v is string => v === '' || uuid(v) },
  graphics_startup: { code: oneOf('webgl2', 'canvas2d'), outcome: oneOf('failed', 'retry_failed', 'recovered') },
}

type Properties<T extends Fields> = keyof T extends never ? Record<string, never> : Values<T>
type Payload<T extends Record<string, Fields>> = {
  [K in keyof T]: { event_type: K, properties: Properties<T[K]> }
}[keyof T]
export type EventName = keyof typeof events
export type MenuName = Values<typeof events.menu_opened>['menu']
export type ScreenName = Values<typeof events.session_snapshot>['screen']
export type PauseReason = Values<typeof events.game_paused>['reason']
export type GraphicsStartup = Values<typeof events.graphics_startup>
export type TrackArgs = { [K in EventName]: [K, Properties<typeof events[K]>] }[EventName]
export type EventContext = Omit<Values<typeof envelope>, 'event_id' | 'occurred_at' | 'event_seq'>
export type AnalyticsEvent =
  | (Values<typeof envelope> & Payload<typeof events>)
  | (Values<typeof v12Envelope> & Payload<typeof v12Events>)
  | (Values<typeof v11Envelope> & Payload<typeof v11Events>)
  | (Values<typeof v10Envelope> & Payload<typeof v10Events>)
  | (Values<typeof v9Envelope> & Payload<typeof v9Events>)
  | (Values<typeof v8Envelope> & Payload<typeof v8Events>)
  | (Values<typeof v7Envelope> & Payload<typeof v7Events>)
  | (Values<typeof v6Envelope> & Payload<typeof v6Events>)
  | (Values<typeof v5Envelope> & Payload<typeof v5Events>)
  | (Values<typeof v4Envelope> & Payload<typeof v4Events>)
  | ((Values<typeof v3Envelope> | Values<typeof legacyEnvelope>) & Payload<typeof legacyEvents>)

const schemas: Record<number, { fields: Fields, catalog: Record<string, Fields> }> = {
  1: { fields: legacyEnvelope, catalog: legacyEvents },
  2: { fields: legacyEnvelope, catalog: legacyEvents },
  3: { fields: v3Envelope, catalog: legacyEvents },
  4: { fields: v4Envelope, catalog: v4Events },
  5: { fields: v5Envelope, catalog: v5Events },
  6: { fields: v6Envelope, catalog: v6Events },
  7: { fields: v7Envelope, catalog: v7Events },
  8: { fields: v8Envelope, catalog: v8Events },
  9: { fields: v9Envelope, catalog: v9Events },
  10: { fields: v10Envelope, catalog: v10Events },
  11: { fields: v11Envelope, catalog: v11Events },
  12: { fields: v12Envelope, catalog: v12Events },
  13: { fields: envelope, catalog: events },
}

function validFields(value: Record<string, unknown>, fields: Fields, extra: number) {
  return Object.keys(value).length === Object.keys(fields).length + extra
    && Object.entries(fields).every(([key, check]) => Object.hasOwn(value, key) && check(value[key]))
}

export const eventBytes = 2048

export function parseBatch(value: unknown): AnalyticsEvent[] {
  const now = Date.now()
  if (!Array.isArray(value) || !value.length || value.length > 20) throw new Error('Invalid batch size')
  for (const item of value) {
    if (!object(item) || !positive(item.schema_version) || !Object.hasOwn(schemas, item.schema_version)) {
      throw new Error('Invalid game event')
    }
    const { fields, catalog } = schemas[item.schema_version]
    if (!validFields(item, fields, 2)
      || typeof item.occurred_at !== 'number' || item.occurred_at < now - 86_400_000 || item.occurred_at > now + 60_000
      || typeof item.event_type !== 'string' || !Object.hasOwn(catalog, item.event_type)
      || (item.event_type === 'site_view' || item.event_type === 'site_play') && item.platform !== 'website'
      || !object(item.properties) || !validFields(item.properties, catalog[item.event_type], 0)) {
      throw new Error('Invalid game event')
    }
  }
  return value
}
