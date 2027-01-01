WITH RECURSIVE
timeline AS MATERIALIZED (
  SELECT platform, player_id, opened_at, schema_version, event_type,
         ROW_NUMBER() OVER (
           PARTITION BY platform, player_id ORDER BY opened_at, session_id,
             event_seq, occurred_at, event_type <> 'game_opened', event_type <> 'army_drawn', received_at, event_id
         ) AS n,
         -- The Journal shipped partway through schema v4.
         CASE WHEN schema_version < 4 OR (schema_version = 4 AND game_version IN
           ('45ebd6925b54','f5c3177e8f71','1f130b05dbcb','b73f259d5319'))
           THEN 'classic' ELSE 'journal' END AS edition,
         CASE WHEN event_type = 'army_drawn' THEN 'summon'
              WHEN event_type IN ('lesson_completed','lesson_skipped') THEN properties ->> '$.lesson' END AS step,
         event_type = 'lesson_skipped' AS skipped,
         CASE WHEN event_type = 'quest_completed' THEN properties ->> '$.quest'
              WHEN event_type = 'lesson_completed' AND properties ->> '$.lesson' = 'village' THEN 'village' END AS quest
  FROM player_openings JOIN player_events USING (platform, player_id, session_id)
  WHERE imported = 0 AND opened_at <= CAST(?3 AS INTEGER) AND occurred_at <= CAST(?3 AS INTEGER)
    AND event_type IN ('game_opened','army_drawn','lesson_completed','lesson_skipped','quest_completed','campaign_completed')
),
victories AS (
  SELECT platform, player_id, MAX(schema_version >= 9) AS eligible,
         MAX(n) FILTER (WHERE event_type = 'campaign_completed') AS last_win
  FROM timeline GROUP BY platform, player_id
),
-- Lock the lesson order at first observation. Only the next expected event advances a player.
walk(platform, player_id, n, edition, path, depth, skipped, quest) AS (
  SELECT platform, player_id, n, edition, ?4 -> edition, 0, 0, NULL
  FROM timeline WHERE n = 1 AND opened_at >= CAST(?1 AS INTEGER) AND opened_at < CAST(?2 AS INTEGER)
  UNION ALL
  SELECT w.platform, w.player_id, t.n, w.edition, w.path,
         w.depth + (t.step IS (w.path ->> w.depth) AND t.step IS NOT NULL AND NOT t.skipped),
         t.skipped AND t.step IS (w.path ->> w.depth),
         CASE WHEN w.depth = json_array_length(w.path) THEN t.quest END
  FROM walk w JOIN timeline t ON t.platform = w.platform AND t.player_id = w.player_id AND t.n = w.n + 1
  WHERE NOT w.skipped
),
players AS (
  SELECT edition, MAX(depth) AS depth, MAX(skipped) AS skipped, COUNT(DISTINCT quest) AS missions, eligible,
         CASE WHEN MAX(n = last_win AND depth = json_array_length(path))
              THEN COUNT(DISTINCT quest) FILTER (WHERE n < last_win) END AS missions_before_win
  FROM walk JOIN victories USING (platform, player_id)
  GROUP BY platform, player_id, edition, eligible, last_win
)
SELECT edition, depth, skipped, missions, eligible, missions_before_win, COUNT(*) AS players
FROM players GROUP BY edition, depth, skipped, missions, eligible, missions_before_win
