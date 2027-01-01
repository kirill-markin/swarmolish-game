WITH history AS (
  SELECT platform, player_id, session_id, source, event_type, properties,
         CASE WHEN event_type = 'play_time' AND properties ->> '$.activeMs' > 0
              THEN occurred_at / 86400000 END AS active_day,
         FIRST_VALUE(session_id) OVER (PARTITION BY platform, player_id ORDER BY opened_at, session_id) AS first_session
  FROM player_events JOIN player_openings USING (platform, player_id, session_id)
  WHERE imported = 0 AND event_type IN ('game_opened', 'game_ready', 'army_drawn', 'settlement_captured',
                                        'upgrade_purchased', 'play_time')
),
visits AS (
  SELECT *, session_id = first_session AS initial,
         MIN(active_day) OVER (PARTITION BY platform, player_id) AS first_day
  FROM history
),
players AS (
  SELECT platform, player_id,
         MAX(source) FILTER (WHERE initial AND event_type = 'game_opened') AS source,
         MAX(properties) FILTER (WHERE initial AND event_type = 'game_opened') AS tags,
         MAX(initial AND event_type = 'game_ready') AS ready,
         MAX(initial AND event_type = 'army_drawn') AS drew,
         MAX(initial AND event_type = 'settlement_captured') AS captured,
         MAX(initial AND event_type = 'upgrade_purchased') AS upgraded,
         SUM(CASE WHEN initial AND event_type = 'play_time' THEN properties ->> '$.activeMs' ELSE 0 END) AS active_ms,
         first_day,
         CASE WHEN first_day + 1 < unixepoch('now') / 86400 THEN MAX(active_day = first_day + 1) END AS d1,
         CASE WHEN first_day + 7 < unixepoch('now') / 86400 THEN MAX(active_day = first_day + 7) END AS d7
  FROM visits GROUP BY platform, player_id, first_day
)
SELECT platform, source, tags ->> '$.medium' AS medium, tags ->> '$.campaign' AS campaign, tags ->> '$.content' AS content,
       COUNT(*) AS players, SUM(ready) AS ready, SUM(drew) AS drew_army,
       SUM(captured) AS captured_settlement, SUM(upgraded) AS bought_upgrade,
       SUM(active_ms >= 60000) AS played_one_minute, ROUND(AVG(active_ms) / 1000, 1) AS avg_first_active_seconds,
       COUNT(first_day) AS active_players,
       COUNT(d1) AS d1_eligible, SUM(d1) AS d1_retained, ROUND(100 * AVG(d1), 1) AS d1_pct,
       COUNT(d7) AS d7_eligible, SUM(d7) AS d7_retained, ROUND(100 * AVG(d7), 1) AS d7_pct
FROM players GROUP BY platform, source, medium, campaign, content
ORDER BY players DESC, platform, source, medium, campaign, content;
