# Game analytics

Choose the [read-only tool](analytics-reports.md) by question.

- Use D1 events for sessions, progression, retention and game performance. These describe only observed play with sharing enabled. Never send gameplay events or a refusal event when sharing is off.
- Use Cloudflare zone analytics for aggregate HTTP traffic. Ordinary requests can appear even when sharing is off, including production tests with `analytics=off`. Reloads and bots can generate requests, and a portal can serve the game outside our zone. Never count requests as players or subtract D1 sessions to estimate refusals.

## When adding a feature

1. Decide which observable actions, outcomes, errors and resource changes matter. Emit each fact once where the game accepts or commits it. For example, count a cast when the simulation accepts it. Keep analysis in SQL so a later report can define its own funnel.
2. Add the event and bounded fields to the [shared TypeScript schema](../src/analytics-schema.ts). Call `track('spell_cast', { spell })` from game code. Use stable content keys and integer units. Pass accepted worker actions with the existing snapshots. Aggregate frequent changes in [game metrics](../src/game-metrics.ts). Never send per-frame, pointer or individual soldier events.
3. Keep old website tabs and distributed ZIPs working. Deploy readers and validators before producers. Preserve prior shapes and use a new event name or a supported schema version for incompatible changes. Never repurpose a field. Keep future experiment assignments or replay references separate and join on session and time.
4. Update affected [reports](../reports/), describe any new semantics here, and test the accepted action, rejected action and stored result. Check [startup cost](startup.md) and [portal builds](art-deployment.md). Never send save contents, free text, raw URLs, user agents, error messages or raw stacks. Only the [diagnostic sanitizer](../src/analytics-errors.ts) may extract script positions.

## What one row means

The [D1 migration](../migrations/0001_analytics.sql) defines `events` and the per-session `openings` view. Each row has a unique event UUID, schema version, event type, JSON properties, client occurrence time and server receipt time in Unix milliseconds. Use occurrence time for play order and receipt time for legacy expiry. Client data is untrusted. Treat counts as estimates, especially for short visits, offline play and slow launches.

- A random player ID persists in the browser's storage partition. Each load with sharing enabled or new opt-in starts a session. A campaign ID survives reloads until reset, import or opt-out. Clearing storage or switching browser, device or embed can create a new player. [Save files](save-files.md) contain none of these IDs. Restoring a campaign is distinct from returning on a later day.
- Each event carries platform, build revision, approximate device class and source. Use short labels such as `?utm_source=reddit&utm_medium=social&utm_campaign=playtest&utm_content=clip_a`. Without a valid source, the client categorizes known referrers or uses the distribution channel. From v7, the opening also stores medium, marketing campaign and content as lowercase ASCII letters, digits, underscores or hyphens (up to 40 characters). Invalid or missing tags become empty strings. Never use a personal identifier in a campaign link. The marketing tag is separate from the saved game’s random `campaign_id`.
- From v13, the [landing page and public Bestiary](../website/client.ts) use the same permission, player ID and test rules as the game. Each measured page has its own session and a temporary campaign ID. It never writes the saved campaign ID or starts a game session. The website footer can turn off sharing. Only the game asks for consent. No site events are backfilled after a new opt-in.
- [Internal links](../src/analytics-attribution.ts) carry only validated marketing labels and test or preview flags. Preserve the external source through the Bestiary and into `/play`. A permitted same-tab Play click leaves its event ID in session storage for the next navigation, valid for one minute. Never put this ID in links or infer a conversion from timing alone.
- From schema v3, [`collection_mode`](../migrations/0003_collection_mode.sql) records how sharing was enabled for that event. `explicit` means the player opted in through the welcome dialog or Settings, including a remembered choice. `automatic` means the regional default applied. Versions 1 and 2 have `unknown`. Standard reports pool all modes. Group or filter events by mode when needed. A mode can change across sessions and does not establish a player's location.
- From [schema v4](../migrations/0004_playtest_telemetry.sql), `event_seq` starts at 1 per session and increases before queuing each event. Use it for within-session order. Retries preserve it. The [delivery report](../reports/delivery.sql) detects gaps up to the last received number. It cannot detect missing tails or whole sessions. Earlier events have no sequence number.
- From v5, [activity timers](../src/analytics-time.ts) measure focused time. Menu time and simulation time are independent. Idle time starts after 60 seconds without keyboard, pointer or wheel input and can overlap either. Focus return restarts the 60 seconds. Never add idle to the other counters or treat it as proof someone left.
- [State samples](../src/analytics-state.ts) use the latest available simulation frame at initialization, every 30 seconds in focus, on focus loss and before a reset or import. Some pauses also trigger a sample. An abrupt exit can lose the last sample. Store only the listed fields, never input contents, coordinates or the frame itself.

## Test traffic

Use `?analytics=off` for routine tests. It takes precedence for this page and leaves the stored mode intact. To check collection itself, open `?analytics=test` in a dedicated browser profile. This marks events with `is_test=1` on this and future loads in the same storage partition until `?analytics=normal`. It never overrides consent, Global Privacy Control, WebDriver or platform restrictions. Already open pages retain their mode.

From schema v6, using the [Debug panel](../src/debug.ts) marks the current analytics session. Collection continues under the same permissions. The client sends the first marker immediately and keeps `is_debug=1` on later events even after closing the panel. The flag is independent of `is_test` and never saved. A new session starts clean unless Debug is already visible when sharing begins.

Use [`player_events` and `player_openings`](../migrations/0006_debug_sessions.sql) for player reports. Once D1 receives any Debug event, `is_debug=1`, `is_test=1` or source `kirill_test`, both views exclude the entire session, including earlier events. Older builds and sessions that lose every Debug marker cannot be identified by Debug use. [QA queries](analytics-reports.md#d1-gameplay) can still read the original events. Tests share the daily limit.

## Event catalog

See the [shared schema](../src/analytics-schema.ts) for allowed properties and values. A session can start mid-campaign. A launch that fails before collection starts may be missing.

| Event | What counts |
| --- | --- |
| `site_view` | A public landing or Bestiary page loads or returns from the back-forward cache with sharing enabled. Records page type and marketing tags. Excludes the privacy page. |
| `site_play` | A visitor activates a Play or Continue link on a measured page. A new tab, missing permission or navigation before configuration may leave an incomplete path. |
| `game_opened` | Game session start stamped with page load time. `returning` means a stored campaign was loaded, even just after a reset. `imported` identifies imported campaigns. Marketing tags start with v7. Only v7 records a starting faction. From v13, `playClick` identifies the initiating website click, or is empty for an unlinked opening. |
| `campaign_completed` | From v9, the last enemy settlement falls. Record the total settlement count once per campaign, including owned ruins. Reloads and imports do not replay a win. |
| `campaign_continued` | From v9, the player dismisses victory with Continue playing or Escape and keeps the campaign. |
| `campaign_reset` | A successful reset from Settings, defeat or the victory dialog (v9), recorded under the old campaign before reload. Cancelling the confirmation never counts. The next campaign gets a new ID. |
| `session_snapshot` | Last observed screen, lesson, settlements owned, upgrade points and whether a quest is tracked. Quests uses `journal`. Other Journal tabs use their own keys. From v12, `overview` identifies the camera scale even during live play and `kingdomCast` identifies a Kingdom spell dialog. V7 also stores the latest observed action category, including camera use, drawing or a blocked command. |
| `game_ready` | Milliseconds from page load until the battle first accepts input. |
| `graphics_startup` | A WebGL 2 or Canvas 2D context was unavailable on launch (`failed`) or retry (`retry_failed`). A successful retry records `recovered` against the last unavailable context. Count these separately from `game_error`. |
| `army_drawn` | First observed summon in the session. |
| `brush_totals` | Completed or interrupted troop strokes, total duration, summons and empty strokes. A stroke can hit range, capacity and cooldown limits and still place troops. [Delayed placements](../src/brush-metrics.ts) count toward their original stroke. |
| `brush_width_changed` | The player switches the summoning brush to 1, 3, 7 or 15 rows. Automatic width changes are excluded. |
| `action_totals` | [Counters](../src/play-metrics.ts) for wizard requests, unreachable routes, stop limits, blocked spell actions and clicks on unaffordable upgrades. A click may just open details. |
| `tool_selected` | Manual hotbar, keyboard, picker or map selection. From v12, `via: journal` indicates that My Kingdom started targeting a spell. Cancelling targeting still counts as a selection. Units use `unit:<contentId>` and Move to Point uses `moveWizard`. Automatic choices and empty slots are excluded. |
| `wizard_order` | For both dragging and Move to Point, a route was accepted, appended, replaced or cleared, or the wizard reached one stop. A superseded request can have no outcome. |
| `control_used` | First observed keydown or pointer press for each input method in a session. No key values or positions. Methods can overlap. |
| `building_destroyed` | First observed building destruction in the session. |
| `lesson_started` | A tutorial step is shown or already active when sharing begins. Repainting the same hint does not count. |
| `lesson_timing` | On completion or skip of an observed step, report focused, unrelated menu and idle milliseconds. Upgrade and quest steps each allow their own Journal tab. Other tabs count as time away. |
| `lesson_skipped` | A pending step is disabled. Skip all counts each pending step, including unseen ones. |
| `lesson_completed` | A pending tutorial step completes. In D1, `properties.backfill = true` marks historical completions inferred from saved progress. `backfill_reason` records the basis and `time_estimated` flags approximate times. Exclude these rows when measuring action timing. Clients cannot supply these fields. |
| `settlement_attempt_started` | A settlement raises the alarm, the opening raid begins or a catastrophe strikes a peaceful site. Resuming an active battle after a pause, camera move or reload keeps the same attempt. |
| `settlement_progress` | Remaining and total buildings (including towers) and living defenders in the sampled battle frames. Background battles report outcomes without sending per-site snapshots. Defender counts can increase with recruitment. |
| `settlement_attempt_ended` | Capture means victory. An alarm ending after 120 simulated seconds without hostility counts as retreat if the site survives. Another alarm starts a retry. The [attempts report](../reports/attempts.sql) leaves unmatched starts unfinished. |
| `settlement_captured` | Site, kind, difficulty at capture (zero means unrated), points earned and new balance. Use the actual [capture reward](game-design.md#capture-rewards) including the capped kingdom bonus and one-time fifth capture point. The event does not distinguish an assault from a legendary strike. |
| `kingdom_action` | Successful foundation (`found`), growth (`raise`), conversion (`convert`), teleport (`teleport`), capital designation (`capital`), alliance (`ally`), automatic foundation (`autoFound`) or resurrection (`secondLife`). Records the site, level, faction, cost and balance. Alliances report the allied faction. Resurrection reports the sacrificed capital before destruction. |
| `conquest_faction_changed` | Player chooses a faction for Divine Conquest or turns it off. Automatic foundations and resurrections never replace the last player action. |
| `settlement_focused` | The player focuses a site from My Kingdom, including a spell shortcut. Automatic camera moves after a cast are excluded. |
| `upgrade_purchased` | Confirmed purchase with upgrade type, reward and cost. From v7, includes the remaining balance after each item in a batch. Migrating old training ranks and refunding removed ranks do not count as purchases. |
| `upgrade_goal_changed` | Player pins or unpins an upgrade. Replacing a pin records only the new goal. Buying it clears the pin automatically. |
| `upgrade_goal_focused` | Player opens the upgrade path from the field tracker. Both goal events use the purchase reward key. |
| `spell_cast` | The simulation accepts a combat spell at any scale. Kingdom magic uses `kingdom_action` and `conquest_faction_changed`. A volley or freehand path counts once, including when it overlaps itself. Never send stroke coordinates. |
| `armageddon_mode_changed` | The player switches between one target and a three-target volley while aiming. A switch can be followed by cancellation. |
| `armageddon_cast` | Target count for one accepted Armageddon (one or three showers, independent of meteor count). Use `spell_cast` alone for total combat casts across spells and builds. |
| `wizard_died` | Campaign-ending death and number of settlements still owned. Phoenix and Second Life prevent defeat. |
| `combat_totals` | Summons, losses, hits, kills and buildings destroyed since the last flush. Sum deltas, never saved kingdom totals. V7 adds `damage` (HP removed by strikes on defenders, buildings or walls) and `kills` (defender killing blows) by attacking troop. `killed` counts victims. Unattributed strikes including spells use `other`. Excludes civilians and passive collapse. V12 also accepts `freehand:iceWall` and `freehand:tornado` for successful drags, a subset of `spell_cast` that excludes two taps. |
| `troops_erased` | Number of troops removed by the eraser since the last flush, including troops outside settlements. |
| `camera_activity` | Counts of manual pan and zoom gestures and crossings into overview since the last flush. Excludes automatic flights and coordinates. |
| `performance_sample` | Frames, elapsed milliseconds and FPS per 30 seconds of play or on pause. V5 includes short intervals, counts gaps strictly over 50 ms and records the longest in rounded milliseconds. |
| `session_activity` | Additional focused, interface and idle milliseconds. Interface time covers all tracked menus, including every Journal tab. |
| `play_time` | Additional simulation milliseconds. Excludes pauses and background time. From v12 this includes live play at overview scale. |
| `audio_changed` | Committed effects, ambience or music slider change in Settings, including zero percent. Excludes defaults and restored values. |
| `music_regenerated` | Each accepted Regenerate music action. The event excludes the music and its seed. |
| `player_color_changed` | The player chooses a different color in Settings. Records the [palette key](../src/content/player-palette.ts). Starting or restoring a campaign does not count. |
| `menu_opened` | Settings, Journal, handbook, army picker or a Kingdom spell dialog (`kingdomCast` from v12) opens. The points shortcut and handbook links can open Journal. Back can reopen the handbook. The [onboarding report](../reports/onboarding.sql) counts both standalone and tab visits to Upgrades. |
| `debug_opened` | The shortcut opens the Debug panel. |
| `debug_closed` | The shortcut or close button hides the panel. |
| `debug_collapsed` | The user collapses the controls. Initial layout is ignored. |
| `debug_expanded` | The user expands the controls. Automatic expansion on open is ignored. |
| `menu_closed` | A tracked dialog closes. Focused milliseconds count the topmost tracked menu only. Sharing enabled mid-menu measures only the remaining time. |
| `journal_tab_selected` | The player switches to Quests, Upgrades, My Kingdom or Bestiary, enters Upgrades through the points shortcut or follows a handbook link into Bestiary. Excludes the default Quests tab on open. |
| `bestiary_category_selected` | The player selects a different Bestiary category tab. Excludes the initial category. |
| `bestiary_navigation` | The player follows an inline link in the Bestiary or Field Handbook (`link`) or returns with Back (`back`). The gameplay report groups by `via` and destination section (`kind`). |
| `quest_tracking_changed` | The player stars or unstars a quest. Automatic tracking changes and save restoration do not count. |
| `quest_target_focused` | The camera accepts a request from the tracked quest title to focus on its target. The flight can be interrupted. |
| `quest_completed` | A campaign objective is met, even if the quest was never starred. Restoring completed quests does not count. From v10, quest events support all [active IDs](../src/quest-ids.ts). Completion records upgrade points earned (zero for a main quest) and the resulting balance. |
| `game_paused` | The simulation stops. From v4 the reason is manual, background, menu, overview, transition, defeat, welcome or other. From v9, `victory` identifies the victory pause and snapshot screen. Only v4–10 accept `overview` as a pause reason. |
| `game_resumed` | The simulation resumes after a pause. |
| `session_backgrounded` | Best-effort signal once per transition to hidden or page hide. The player can return within the same session. |
| `session_foregrounded` | A hidden page becomes visible again, even if the simulation stays paused. Window focus alone does not count. |
| `game_error` | Load, save, rendering, worker, runtime, import or export failure. From v11, [diagnostics](#error-diagnostics) add a bounded exception category, stage, browser and OS family, last action and script positions. |
| `save_imported` | The replacement transaction succeeds, recorded in the source session before reload. |
| `save_exported` | The game requests a download. Completion is unknown. |

## Error diagnostics

Call `trackFailure(kind, cause)` at the failure source. Keep the original exception or worker error event as the cause of any player-facing wrapper. Never send text from an exception. Only up to five generated script basenames with one-based line and column from the game's asset directory are eligible. Browser and OS families are estimates. Missing frames or an unknown exception are valid.

- `entry` covers the first uncaught error, rejection or failed module before startup analytics takes over. The [entry hook](../scripts/analytics-entry.ts) needs the collector and its imports to load independently. It sends a standalone error only if sharing already applies, without a prompt or a guessed opening. Include sessions without openings in error reports.
- `startup` lasts until `game_ready`, then `play` includes menus and pauses. The [client](../src/analytics-client.ts) sends each distinct kind, exception, stage and first position immediately, once per session, up to ten groups. Counts measure affected sessions, not every recurrence. The normal sharing and test rules apply.

## Collection and operations

The game has no analytics SDK or reporting endpoint. A [small entry module](../src/analytics.ts) buffers startup facts in memory. The [client](../src/analytics-client.ts) loads after the first playable frame, on an error, or when startup stalls for ten seconds. A blocked request, unavailable storage or denied permission must never delay play, saves or imports.

Use [welcome preview](https://swarmolish.com/play?analytics=off&welcome=preview) to inspect the two checkboxes in any region, even after a previous choice. On website and itch builds, `welcome=preview` shows the dialog on each load without contacting the collector or reading or changing the stored terms and analytics choices. Play dismisses it. Open the normal game URL to change sharing in Settings → Privacy. Gameplay still saves normally.

[Platform rules](../src/platforms.ts) allow collection on the production website and approved itch game origins only. Development, previews, WebDriver, CrazyGames, Poki and standalone builds do not send events. Follow the [production testing rule](../AGENTS.md#gameplay-and-engineering). Recheck portal rules and actual iframe origins before distribution.

[Local counters](platforms.md#progress-and-identity) use content IDs. The client converts combat deltas to the original catalog aliases before sending them so existing reports and distributed builds agree. Keep translated labels out of events.

The [Worker](../worker/analytics.ts) uses Cloudflare location metadata for `GET /analytics/config`. The response contains only the enable and consent flags. Locations in the opt-in list, unknown countries and unrecognized Canadian provinces require a choice. Other locations default to automatic collection with opt-out. This is a product policy, not a worldwide legal determination. Review it against local rules and the operator’s obligations before expanding distribution. Cloudflare handles network addresses for delivery and rate limiting. Events store neither addresses nor location.

The [welcome dialog](../src/analytics-choice.ts) pauses the battle only when a choice is needed. Play requires acceptance of the Terms of Use. Sharing is separate and unchecked. Only an explicit opt-in starts identification and sending in these regions. The browser remembers terms acceptance and the sharing decision separately. A new opt-in resets combat counters. Settings provides the [terms and privacy policy](../src/locale/en/legal.ts) and a sharing control when collection is available. Switching off stops collection, drops the queue and removes browser IDs. Global Privacy Control disables collection.

[Delivery](../src/analytics-delivery.ts) sends ten events at a time with keepalive and retries transient failures twice with the same IDs. Hiding the page, resetting a campaign and importing a file trigger immediate delivery. The [game queue](../src/analytics-outbox.ts) retains up to 128 unacknowledged events in tab storage across reloads. Resume only with sharing enabled for the same player, platform, collection mode and test setting. Discard invalid or expired events and clear the queue on opt-out. Storage restrictions, tab closure and prolonged outages can still cause loss.

The [Worker](../worker/analytics.ts) checks origin, method, content, timestamps and the full batch. A single insert deduplicates retries. [Wrangler](../wrangler.jsonc) configures the limiter, D1 binding and daily cleanup. The [daily limit of 100,000 new events](../migrations/0005_daily_event_limit.sql) resets at midnight UTC. Check the control row before interpreting a sudden drop.

## Retention and storage

- [Schema versions 2 and later](../src/analytics-schema.ts) have no automatic expiry. The [history migration](../migrations/0002_analytics_history.sql) removes the lifetime row cap. Keep the 90-day cleanup for version 1 rows, including new arrivals from older tabs and ZIPs. Never roll back to an unfiltered cleanup job against this database.
- [Sharing choices](../src/analytics-consent.ts) preserve refusals. A legacy 90-day opt-in or automatic ID never enables indefinite collection. In automatic regions these players can opt in through Settings without a prompt. Turning off sharing stops new collection. It does not erase stored history.
- At 80% of the [10 GB production D1 limit](https://developers.cloudflare.com/d1/platform/limits/), the daily Worker job warns in Workers Logs and the SQL reader warns on stderr. Adjust the [capacity](../worker/analytics-storage.ts) if the plan changes. The warning never deletes events or blocks ingestion.
- Periodically review whether older data is still needed. For manual cleanup, check the selected dates and counts with the read-only reader. Use a trusted operator connection for deletion. Select by `received_at` in UTC milliseconds, delete in small batches and recheck counts. The delete trigger updates `retained`. Removing early activity changes cohort dates and may separate sessions from their opening events.

Apply new migrations with `npx wrangler d1 migrations apply swarmolish-analytics --remote` from a trusted deployment environment. Monitor limits with the read-only reader. For an emergency stop, an operator with D1 write access can run the update below in Cloudflare. Set enabled back to 1 to resume on subsequent loads. Keep write credentials out of reporting and client builds.

```sql
SELECT enabled, day, today, daily_limit, retained FROM analytics_control WHERE id = 1;
UPDATE analytics_control SET enabled = 0 WHERE id = 1;
```
