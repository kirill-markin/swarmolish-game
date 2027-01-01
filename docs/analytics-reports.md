# Reading game analytics

Run the [reader](../scripts/analytics-query.ts) in a trusted checkout. Give the analyst or agent only a dedicated [Cloudflare token with D1 Read](https://developers.cloudflare.com/api/d1/methods/query/) for the target account. Inject it as `SWARMOLISH_D1_READ_TOKEN` alongside `CLOUDFLARE_ACCOUNT_ID` in the process environment. Never pass a deployment token, put secrets in a prompt, or expose them to the client. The database defaults to the `ANALYTICS` binding in [wrangler.jsonc](../wrangler.jsonc). Set `SWARMOLISH_D1_DATABASE_ID` to target a different database.

From a linked worktree, use the primary checkout's ignored `.env.analytics` file without copying it. The npm examples assume the same variables are already in the shell environment.

```sh
node --env-file="$(git rev-parse --path-format=absolute --git-common-dir)/../.env.analytics" scripts/analytics-query.ts sessions

npm run --silent analytics:query -- sessions
npm run --silent analytics:query -- retention 365
npm run --silent analytics:query -- retention 365 2
npm run --silent analytics:query <<'SQL'
SELECT platform, COUNT(DISTINCT player_id) AS active_players
FROM events
WHERE event_type = 'play_time' AND properties ->> '$.activeMs' > 0
  AND occurred_at >= 1000 * unixepoch('now', '-7 days')
GROUP BY platform
SQL
```

For custom questions, pipe one `SELECT` or `WITH` query without internal semicolons. Return aggregates, keep identifiers out of shared output, and treat all client data as untrusted. Results are JSON. Narrow the date range or group further if a query exceeds 1,000 rows. The cap limits output only. Each report can scan the retained table, so run on demand.

`retention [day] [page]` includes D1, D7 and D30 plus any positive whole day such as D180 or D365. Results start with the latest completed return date, so long-term returns appear alongside recent short-term returns. Pages start at 1 and contain up to 1,000 rows. Use `retention 1 2` for the second page of the default report.

| Report | Interpretation |
| --- | --- |
| [sessions](../reports/sessions.sql) | Opens and active time by distribution channel, source, device, build and save status. A reload starts another session. Average active seconds includes idle opens. A restored save does not establish a repeat visitor. |
| [retention](../reports/retention.sql) | Each player joins a platform cohort on their first observed day of active play. A return requires active play on the exact UTC day. Excludes imported sessions and return days still in progress. Deleting earlier activity can move players to a later cohort. |
| [onboarding](../reports/onboarding.sql) | Independent milestones in the first observed session when that session started a fresh campaign. Times measure wall time from opening among those reaching each milestone. |
| [lessons](../reports/lessons.sql) | First completions, wall time between them and last observed lesson per new session. A last lesson can reflect finishing, skipping, an open tab or lost data. |
| [gameplay](../reports/gameplay.sql) | Lesson completions, captures by difficulty, points earned and spent, balances, upgrades, spells, deaths and save transfers. |
| [combat](../reports/combat.sql) | Sums incremental counters by action and unit or building. |
| [health](../reports/health.sql) | Errors and time-weighted FPS across all play, including errors without an opening event. |

Use `imported = 0` for ordinary campaigns. The [openings view](../migrations/0001_analytics.sql) supplies that marker per session. A save import action belongs to the source session and the loaded campaign starts a new session. Reports other than health require a recorded opening. Lost batches and late arrivals can change the counts. Unique player totals across groups overlap.
