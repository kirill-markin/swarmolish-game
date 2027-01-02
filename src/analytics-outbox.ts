import { eventBytes, parseBatch, type AnalyticsEvent, type EventContext } from './analytics-schema.ts'
import { pendingPrefix, pendingKeys, withTabStorage } from './analytics-consent.ts'

const limit = 128
const encoder = new TextEncoder()

function restore(key: string, value: string, context: EventContext) {
  if (encoder.encode(value).length > eventBytes) return
  try {
    const [event] = parseBatch([JSON.parse(value)])
    if (pendingPrefix + event.event_id === key && event.player_id === context.player_id &&
        event.platform === context.platform && 'is_test' in event && event.is_test === context.is_test &&
        event.collection_mode === context.collection_mode) return event
  } catch (error) {
    console.warn('Discarding an invalid or expired analytics event.', error)
  }
}

// Keep each event independent so an old page's late response can only remove its own IDs.
export function gameOutbox(context: EventContext) {
  const recovered: AnalyticsEvent[] = []
  withTabStorage(storage => {
    for (const key of pendingKeys(storage)) {
      const value = storage.getItem(key)
      const event = value && restore(key, value, context)
      if (event) recovered.push(event)
      else storage.removeItem(key)
    }
  })
  recovered.sort((a, b) => a.occurred_at - b.occurred_at)
  const ids = new Set(recovered.map(event => event.event_id))

  function remove(storage: Storage, id: string) {
    storage.removeItem(pendingPrefix + id)
    ids.delete(id)
  }

  return {
    recovered,
    add(event: AnalyticsEvent) {
      withTabStorage(storage => {
        while (ids.size >= limit) remove(storage, ids.values().next().value!)
        storage.setItem(pendingPrefix + event.event_id, JSON.stringify(event))
        ids.add(event.event_id)
      })
    },
    discard(batch: AnalyticsEvent[]) {
      withTabStorage(storage => {
        for (const event of batch) remove(storage, event.event_id)
      })
    },
    clear() {
      withTabStorage(storage => {
        for (const id of ids) remove(storage, id)
      })
    },
  }
}
