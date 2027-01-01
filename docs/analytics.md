# Game analytics

Use the [read-only SQL guide](analytics-reports.md) for player questions. The game has no analytics SDK or reporting endpoint. A [small entry module](../src/analytics.ts) buffers startup facts in memory. The [client](../src/analytics-client.ts) loads after the first playable frame, on an error, or when startup stalls for ten seconds. A blocked request, unavailable storage or denied permission must never delay play, saves or imports.

## When adding a feature

1. Decide which observable actions, outcomes, errors and resource changes matter. Emit each fact once where the game accepts or commits it. For example, count a cast when the simulation accepts it. Keep analysis in SQL so a later report can define its own funnel.
2. Add the event and bounded fields to the [shared TypeScript schema](../src/analytics-schema.ts). Call `track('spell_cast', { spell })` from game code. Use stable content keys and integer units. Pass accepted worker actions with the existing snapshots. Aggregate frequent changes in [game metrics](../src/game-metrics.ts). Never send per-frame, pointer or individual soldier events.
3. Keep old website tabs and distributed ZIPs working. Deploy readers and validators before producers. Preserve prior shapes and use a new event name or a supported schema version for incompatible changes. Never repurpose a field. Keep future experiment assignments or replay references separate and join on session and time.
4. Update affected [reports](../reports/), describe any new semantics here, and test the accepted action, rejected action and stored result. Check [startup cost](startup.md) and [portal builds](art-deployment.md). Never send save contents, free text, raw URLs, user agents, error messages or stacks.

## What one row means

The [D1 migration](../migrations/0001_analytics.sql) defines `events` and the per-session `openings` view. Each row has a unique event UUID, schema version, event type, JSON properties, client occurrence time and server receipt time in Unix milliseconds. Use occurrence time for play order and receipt time for legacy expiry. Client data is untrusted. Treat counts as estimates, especially for short visits, offline play and slow launches.

- A random player ID persists in the browser's storage partition. Each page load starts a session. A campaign ID survives reloads until reset or import. Clearing storage or switching browser, device or embed can create a new player. [Save files](save-files.md) contain none of these IDs. Restoring a campaign is distinct from returning on a later day.
- Each event carries platform, build revision, approximate device class and source. Use short channel labels such as `?utm_source=reddit`. Otherwise the client categorizes known referrers or uses the distribution channel. Never use a personal identifier in a campaign link.
- Opening and ready events measure observed loads. A launch that fails before collection starts may be missing. First summon, first building loss and completed lessons mark independent milestones. A session can start partway through a campaign.
- Active milliseconds are deltas while the simulation runs. Pauses, background time and overview pauses are excluded. FPS windows cover 30 seconds or at least five seconds before pause. Combat counts are deltas since the last flush. Sum deltas, never saved kingdom totals.
- Settings records a committed change to either audio slider with the channel and integer percentage, including zero. The [gameplay report](../reports/gameplay.sql) averages these changes per channel. Defaults and restored values are excluded. Count each accepted Regenerate music action separately, without the generated music or seed.
- Capture records site, kind, current rating (zero means unrated), points earned and new balance. Upgrades record confirmed cost. Casts, wizard deaths, save transfers and categorized errors are independent facts. Export means a download was requested. Import means the replacement transaction succeeded.

## Collection and operations

Use [welcome preview](https://swarmolish.com/?analytics=off&welcome=preview) to inspect the two checkboxes in any region, even after a previous choice. On website and itch builds, `welcome=preview` shows the dialog on each load without contacting the collector or reading or changing the stored terms and analytics choices. Play dismisses it. Open the normal game URL to change sharing in Settings → Privacy. Gameplay still saves normally.

[Platform rules](../src/platforms.ts) allow collection on the production website and approved itch game origins only. Development, previews, WebDriver, CrazyGames, Poki and standalone builds do not send events. Opening Debug stops further collection for that page. Follow the [production testing rule](../AGENTS.md#gameplay-and-engineering). Recheck portal rules and actual iframe origins before distribution.

[Local counters](platforms.md#progress-and-identity) use content IDs. The client converts combat deltas to the original catalog aliases before sending them so existing reports and distributed builds agree. Keep translated labels out of events.

The [Worker](../worker/analytics.ts) uses Cloudflare location metadata for `GET /analytics/config`. The response contains only the enable and consent flags. Locations in the opt-in list, unknown countries and unrecognized Canadian provinces require a choice. Other locations default to automatic collection with opt-out. This is a product policy, not a worldwide legal determination. Review it against local rules and the operator’s obligations before expanding distribution. Cloudflare handles network addresses for delivery and rate limiting. Events store neither addresses nor location.

The [welcome dialog](../src/analytics-choice.ts) pauses the battle only when a choice is needed. Play requires acceptance of the Terms of Use. Sharing is separate and unchecked. Only an explicit opt-in starts identification and sending in these regions. The browser remembers terms acceptance and the sharing decision separately. A new opt-in resets combat counters. Settings provides the [terms and privacy policy](../src/locale/en/legal.ts) and a sharing control when collection is available. Switching off stops collection, drops the queue and removes browser IDs. Global Privacy Control disables collection.

[Delivery](../src/analytics-delivery.ts) keeps a bounded memory queue, sends ten events at a time with keepalive, and retries transient failures twice with the same IDs. Hiding the page and importing a file trigger immediate delivery. The [Worker](../worker/analytics.ts) checks origin, method, content, timestamps and the full batch. A single insert deduplicates retries. [Wrangler](../wrangler.jsonc) configures the limiter, D1 binding and daily cleanup. The daily limit of 10,000 new events resets at midnight UTC. Check the control row before interpreting a sudden drop.

## Retention and storage

- [Schema version 2](../src/analytics-schema.ts) records have no automatic expiry. The [history migration](../migrations/0002_analytics_history.sql) removes the lifetime row cap. Keep the 90-day cleanup for version 1 rows, including new arrivals from older tabs and ZIPs. Never roll back to an unfiltered cleanup job against this database.
- [Sharing choices](../src/analytics-consent.ts) preserve refusals. A legacy 90-day opt-in or automatic ID never enables indefinite collection. In automatic regions these players can opt in through Settings without a prompt. Turning off sharing stops new collection. It does not erase stored history.
- At 80% of the [10 GB production D1 limit](https://developers.cloudflare.com/d1/platform/limits/), the daily Worker job warns in Workers Logs and the SQL reader warns on stderr. Adjust the [capacity](../worker/analytics-storage.ts) if the plan changes. The warning never deletes events or blocks ingestion.
- Periodically review whether older data is still needed. For manual cleanup, check the selected dates and counts with the read-only reader. Use a trusted operator connection for deletion. Select by `received_at` in UTC milliseconds, delete in small batches and recheck counts. The delete trigger updates `retained`. Removing early activity changes cohort dates and may separate sessions from their opening events.

Apply new migrations with `npx wrangler d1 migrations apply swarmolish-analytics --remote` from a trusted deployment environment. Monitor limits with the read-only reader. For an emergency stop, an operator with D1 write access can run the update below in Cloudflare. Set enabled back to 1 to resume on subsequent loads. Keep write credentials out of reporting and client builds.

```sql
SELECT enabled, day, today, daily_limit, retained FROM analytics_control WHERE id = 1;
UPDATE analytics_control SET enabled = 0 WHERE id = 1;
```
