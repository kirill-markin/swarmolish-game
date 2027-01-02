# Reading game analytics

Use the [event catalog and source rules](analytics.md) before comparing reports. Run both readers only in a trusted checkout. Keep dedicated read tokens in the environment or the primary checkout's ignored `.env.analytics`. Never use deployment credentials, copy secrets to linked worktrees or expose them to the client. The npm examples assume exported variables.

## Private dashboard

Open [Overview](https://analytics.swarmolish.com/) with the owner's Google account. **Players** excludes entire test sessions, including events before a late Debug marker. **QA & Debug** shows only those sessions. Keep detailed investigations in the read-only CLI tools below.

The [overview query](../dashboard/overview.sql) compares 1–366 inclusive UTC days with the preceding period of equal length. The default seven days include today, which is incomplete. Count a browser separately on each platform and exclude imported sessions.

- New players have their first observed opening in the period, including restored saves. **First session** follows only fresh starts in that first session, in order, through two distinct captures. Upgrades are optional.
- DAU, WAU and MAU count active players over 1, 7 and 30 days ending on the last selected day. Session duration and frequency use positive play samples inside the period. A session crossing midnight can contribute to both days.
- D1, D7 and D30 use **return dates** in the period. For each completed date, divide exact-day returns by players first active that many days earlier, pooling counts across dates. An empty denominator means the rate is unknown.

[Website conversion](../dashboard/conversion.sql) follows recorded landing and Bestiary views in the selected period through today. A view can produce several Play or Continue clicks but counts once per step. Attribute the opening to the page with the matching click and browser ID. Require positive play time in that game session for **Played**. Direct game loads, imports and unmatched events receive no conversion credit. Percentages use recorded views with sharing enabled.

[Errors](https://analytics.swarmolish.com/#errors) uses the same dates and audience, including failures without an opening. [Groups](../dashboard/errors.sql) rank by affected players per build, kind, exception, stage and first recorded location. Older reports have only a kind and build. Inspect the latest occurrence to see its environment and up to eight preceding events from that session, even across a date boundary. The [graphics summary](../dashboard/graphics.sql) counts failed starts, failed retries and recoveries separately from unexpected exceptions.

**Open** includes regressions. Resolve, ignore or reopen a group with an optional note. The owner-only [dashboard Worker](../dashboard/worker.ts) stores [decisions](../dashboard/status.sql) in the separate `STATUS` database, independently for Players and QA. Player history stays read-only. The closing build comes from the live game's `/release.json`. Refresh before editing a stale card.

[Matching](../dashboard/issues.ts) uses kind, exception, stage and the first original location from private source maps. Unique unchanged lines can move within a file. Other mapped frames use exact source positions. Without a mapping, decisions apply only to that build and recorded position. Resolved issues count as regressions on different builds whose maps were published after closure. Older tabs and ignored groups stay closed.

[Feedback](https://analytics.swarmolish.com/#feedback) lists [voluntary submissions](../dashboard/feedback.sql) by receipt date, newest first. It opens on **Open**. Mark a submission as reviewed to hide it, or select **Reviewed** to find and reopen it. The dashboard can change only the [feedback status](../worker/feedback-status.ts) through a private [service binding](../worker/index.ts). Feedback has no audience filter or link to analytics IDs. Treat messages, reply addresses and screenshots as private, untrusted content. Screenshots load only when requested.

The [separate Worker](../dashboard/wrangler.jsonc) protects every asset and report endpoint including status changes and screenshot requests with Cloudflare Access. Keep the whole hostname behind one allow policy for the owner with Google as the only login method. Keep previews and workers.dev off. The [Worker](../dashboard/access.ts) also checks the signed app token, issuer, audience, origin and owner. Keep only `OWNER_EMAIL`, `CLOUDFLARE_ACCOUNT_ID`, `SWARMOLISH_D1_READ_TOKEN`, `SWARMOLISH_ZONE_ID` and `SWARMOLISH_ZONE_READ_TOKEN` in its secrets. Keep player identifiers and custom SQL out of the web API.

Deploy separately after applying [D1 migrations](analytics.md) and deploying the game Worker with its release ID and `FeedbackReview` entrypoint. Before first use, apply `dashboard/status.sql` to `swarmolish-error-status` with Wrangler using the dashboard config. On the first deployment after the move, append `--var "SWARMOLISH_PLAY_LAUNCHED_AT:$launch"` with `launch` set to the game deployment’s actual UTC timestamp ending in `Z`. Preserve this value on subsequent deployments. Missing or invalid values disable HTTP estimates.

With root dependencies installed, run the following in a trusted checkout. Supply deployment credentials to Wrangler only. Verify anonymous requests to `/` and all [report endpoints](../dashboard/worker.ts) redirect to Access and the owner can load all three tabs.

```sh
npm ci --prefix dashboard
npm --prefix dashboard test
npm --prefix dashboard run build
npx wrangler@4.177.0 deploy --config dashboard/wrangler.jsonc --no-bundle --keep-vars
```

### Progression

The [ordered funnel](../dashboard/progression.sql) follows each platform and player ID from its first observed non-imported opening in the selected period across subsequent visits through now. It pools sharing modes. Website loads are a separate [Cloudflare estimate](#cloudflare-http-traffic) for both audiences. Never use loads as the conversion denominator.

- Require a first summon and each applicable lesson in order. Count each player once per step. An explicit skip of the next lesson stops that path. Missing or early events earn no credit. A drop can reflect missing observations or a restored save.
- The opening build fixes the [lesson sequence](../dashboard/progression.ts). Onboarding completion requires the whole applicable sequence.
- After onboarding, count each distinct main or optional mission once, in any order. The classic village lesson and the village quest share one ID. Show milestones at 1, 2, 3 and 5, then double up to the [active mission count](../src/quest-ids.ts). Milestones above one require at least one visit on schema v10 or later.
- Bars use eligible starters. Step rates use the previous applicable milestone. **Game completed** separately measures recorded `campaign_completed` events after the first mission among players with a v9 or later visit. Exclude this separate outcome from the largest step drop.
- When the path changes, retain earlier sequences, select the new one by a distinguishable release or schema version and update the [mixed-version test](../dashboard/overview.test.mjs). Keep event IDs independent of reports. Rebuild and deploy the dashboard when the catalog changes.

## Cloudflare HTTP traffic

Give the [traffic reader](../scripts/analytics-traffic.ts) `SWARMOLISH_ZONE_ID` and `SWARMOLISH_ZONE_READ_TOKEN` with [Zone → Analytics → Read](https://developers.cloudflare.com/analytics/graphql-api/getting-started/authentication/api-token-auth/) limited to `swarmolish.com`. It reads existing HTTP aggregates without adding any requests to the game.

```sh
node --env-file="$(git rev-parse --path-format=absolute --git-common-dir)/../.env.analytics" scripts/analytics-traffic.ts
npm run --silent analytics:traffic
npm run --silent analytics:traffic -- "$(date -u +%F)"
```

The default window is the last 24 hours. Supply a UTC date (`YYYY-MM-DD`) for one calendar day, cut off at the current time. The JSON range includes `start` and excludes `end`. Cloudflare limits available history and can [sample requests](https://developers.cloudflare.com/analytics/graphql-api/sampling/). Recent totals may change.

- `website` covers incoming requests to the apex domain. `requests` counts requests, `responseBytes` measures transfer and `byStatus` counts responses by HTTP code. Check 4xx and 5xx separately.
- `rootHtml`, `playHtml` and `bestiaryHtml` count successful HTML GETs to `/`, `/play` and `/bestiary/*`. The [dashboard](../dashboard/traffic.ts) counts `/` as game loads before the move and landing loads afterward, when `/play` becomes the game. Estimates include tests, bots and reloads. They are unavailable outside the rolling 31-day window.
- `config` counts GET /analytics/config, including calls before a choice. `assets` counts GET requests under /assets/. Do not add these subsets to the website total.
- `cdn` covers GET requests to assets.swarmolish.com separately. Builds and automated checks also fetch resources. Portal-hosted pages and locally cached files may never reach Cloudflare.
- `origin` covers website requests with a positive origin response duration. The average is `null` when none are measured. It cannot establish browser load time or FPS.

## D1 gameplay

Give the [SQL reader](../scripts/analytics-query.ts) a dedicated [Cloudflare token with D1 Read](https://developers.cloudflare.com/api/d1/methods/query/) for the target account. Inject it as `SWARMOLISH_D1_READ_TOKEN` alongside `CLOUDFLARE_ACCOUNT_ID` in the process environment. The database defaults to the `ANALYTICS` binding in [wrangler.jsonc](../wrangler.jsonc). Set `SWARMOLISH_D1_DATABASE_ID` to target a different database.

Use [`player_events`](../migrations/0006_debug_sessions.sql) and [`player_openings`](../migrations/0004_playtest_telemetry.sql) for player questions. All standard reports exclude entire [test sessions](analytics.md#test-traffic) before computing first visits or retention. A late Debug marker can change earlier totals for the same session. Other sessions from the same browser remain eligible. Reports pool collection modes. Add `AND collection_mode = 'explicit'` for explicit opt-ins only. A player can appear in more than one group.

For QA only, `events` and `openings` include tests. Join `test_sessions` to include activity before Debug opened. Its three independent flags record persistent test mode, legacy source `kirill_test` and Debug use. Remove the `WHERE` line to count all test traffic. Cloudflare HTTP totals include test requests.

```sql
SELECT t.is_test, t.is_kirill_test, t.is_debug, COUNT(*) AS events
FROM events AS e JOIN test_sessions AS t USING (platform, player_id, session_id)
WHERE t.is_debug = 1
GROUP BY t.is_test, t.is_kirill_test, t.is_debug
```

```sh
node --env-file="$(git rev-parse --path-format=absolute --git-common-dir)/../.env.analytics" scripts/analytics-query.ts sessions

npm run --silent analytics:audit
npm run --silent analytics:query -- sessions
npm run --silent analytics:query -- first-five
npm run --silent analytics:query -- acquisition
npm run --silent analytics:query -- attempts
npm run --silent analytics:query -- last-state
npm run --silent analytics:query -- delivery
npm run --silent analytics:query -- retention 365
npm run --silent analytics:query -- retention 365 2
npm run --silent analytics:query <<'SQL'
SELECT platform, collection_mode, COUNT(DISTINCT player_id) AS active_players
FROM player_events
WHERE event_type = 'play_time' AND properties ->> '$.activeMs' > 0
  AND occurred_at >= 1000 * unixepoch('now', '-7 days')
GROUP BY platform, collection_mode
SQL
```

For custom questions, pipe one `SELECT` or `WITH` query without internal semicolons. Return aggregates, keep identifiers out of shared output, and treat all client data as untrusted. Results are JSON. Narrow the date range or group further if a query exceeds 1,000 rows. The cap limits output only. Each report can scan the retained table, so run on demand.

`retention [day] [page]` includes D1, D7 and D30 plus any positive whole day such as D180 or D365. Results start with the latest completed return date, so long-term returns appear alongside recent short-term returns. Pages start at 1 and contain up to 1,000 rows. Use `retention 1 2` for the second page of the default report.

Run [the audit](../reports/audit.sql) before interpreting results. It separates QA from players, reports affected sessions by platform and leaves data unchanged. Warnings cover missing openings, sequence gaps and battle progress or outcomes without a start. Late delivery can resolve them. Violations include duplicates, inconsistent timers, changing context, missing Debug flags or test leakage. Inspect nonzero columns even when the command succeeds. A missing tail or entire session cannot be detected.

Version 5 adds time breakdowns, returns to the foreground, state and progress samples, and frame stalls. Missing measurements are unknown. Idle time overlaps the other timers.

| Report | Interpretation |
| --- | --- |
| [sessions](../reports/sessions.sql) | Opens and active time by distribution channel, source, device, build and save status. A reload starts another session. Active time measures simulation, including sessions with zero play. Compare builds separately across v12, when overview play started counting as active time. Focused, interface and idle averages use only `measured_sessions`. Foreground returns include paused visits. A restored save does not establish a repeat visitor. Input method counts overlap. |
| [last-state](../reports/last-state.sql) | Latest snapshot by sequence per measured session. Groups by build, screen, lesson and quest tracking. A session can still be open. |
| [retention](../reports/retention.sql) | Each player joins a platform cohort on their first observed day of active play. A return requires active play on the exact UTC day. Excludes imported sessions and return days still in progress. Deleting earlier activity can move players to a later cohort. |
| [first-five](../reports/first-five.sql) | Minutes 1–5 from the first observed fresh opening, once five minutes have elapsed. Each bucket counts players with that event in that minute, with active players counted in every minute overlapped by reported play time. |
| [activation](../reports/activation.sql) | Ordered milestones in the first fresh campaign across reloads. Draw troops, capture a site, buy an upgrade, then capture a different site. The percentage uses all qualifying openings. |
| [engagement](../reports/engagement.sql) | DAU, WAU and MAU over 1, 7 and 30 UTC dates including today. Positive play samples in the window determine active sessions, sessions per player and duration bands. Excludes imports. |
| [drop-off](../reports/drop-off.sql) | After 30 minutes without a receipt, group by last discrete action and latest sampled intent, screen and lesson. Later opens and active returns are counted separately. Inactivity does not prove a player quit. |
| [acquisition](../reports/acquisition.sql) | First observed non-imported session per player and platform, including restored saves. First-session performance and mature D1/D7 retention from the first active UTC day. Historical marketing fields are null. From v7, missing or invalid tags are empty. |
| [builds](../reports/builds.sql) | Compare readiness, play, draw, capture, errors and weighted FPS by build, device and save status. Excludes imports. Differences can reflect audience mix. |
| [onboarding](../reports/onboarding.sql) | Independent milestones in the first observed session when that session started a fresh campaign. Times measure wall time from opening among those reaching each milestone. |
| [lessons](../reports/lessons.sql) | First fresh sessions with a start, skip or completion (`reached`) for each lesson. These can overlap. Wall times and `last_observed` use first completions. Focused time on the lesson screen excludes other menus. Time breakdowns pool timed completions and skips in measured sessions. `no_completed_lesson` counts sessions without any completion. Starts and skips require v4. |
| [gameplay](../reports/gameplay.sql) | Tutorial activity, menus, Journal tabs, Bestiary categories, quest and upgrade tracking, target focus and quest completion, pause and reset reasons, backgrounding, economy, captures, spells, deaths, save transfers, audio changes and player color changes by palette key (`kind`). Menu durations average observed closes. For camera, eraser and brush activity use the summed counters. For `action_totals` read `kind` and `occurrences`. For manual brush changes, `kind` gives the chosen row count. For Armageddon mode changes and casts it gives the number of targeted areas. Count combat spells using only `spell_cast`. `actions` counts event rows per group. For Kingdom magic, distinguish `tool_selected` (including `via = journal`), `kingdomCast` menu opens and completed actions. Kingdom actions group by kind, faction and level as defined in the [event catalog](analytics.md#event-catalog). Divine Conquest settings group by selected faction or `off`. Balances after captures, quest completions, tree purchases and kingdom actions are separate. |
| [attempts](../reports/attempts.sql) | Pair a start with the next outcome for the same player, campaign and site across reloads. Group by first observed build and site. `resumed_without_start` groups unmatched progress or outcomes separately. Retries require repeated confirmed starts. Only matched battles have wall durations including pauses and reloads. Observed active seconds clip available play intervals to each battle. Simultaneous battles share that campaign time. A start without an end before the next start is unfinished. Remaining buildings and defenders use only the last sample of each unfinished attempt with progress. Lost events can affect counts. |
| [combat](../reports/combat.sql) | Sums incremental counters by action and unit or building. |
| [health](../reports/health.sql) | Errors, graphics starts and retries by `graphics_code` and `graphics_outcome`, time-weighted FPS, individual frames over 50 ms and worst frame duration, including sessions without an opening event. |
| [delivery](../reports/delivery.sql) | Missing and repeated sequence numbers per build across v4 and later sessions, including sessions missing their opening. A gap can close when a retry arrives. A lost tail or entirely missing session is undetectable. |

Use `imported = 0` for ordinary campaigns. A save import action belongs to the source session and the loaded campaign starts a new session. Player reports other than health and delivery require a recorded opening. Unique player totals across groups overlap.
