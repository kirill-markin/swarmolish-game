WITH periods(days) AS (VALUES (1), (7), (30)),
samples AS (
  SELECT platform, player_id, session_id, properties ->> '$.activeMs' AS active_ms,
         unixepoch('now') / 86400 - occurred_at / 86400000 AS days_ago
  FROM player_events JOIN player_openings USING (platform, player_id, session_id)
  WHERE imported = 0 AND event_type = 'play_time' AND properties ->> '$.activeMs' > 0
    AND occurred_at >= 1000 * unixepoch('now', 'start of day', '-29 days')
    AND occurred_at <= 1000 * unixepoch('now', 'subsec')
),
sessions AS (
  SELECT platform, days, player_id, session_id, SUM(active_ms) AS ms
  FROM samples CROSS JOIN periods WHERE days_ago < days
  GROUP BY platform, days, player_id, session_id
)
SELECT platform, days, COUNT(DISTINCT player_id) AS active_players, COUNT(ms) AS active_sessions,
       ROUND(1.0 * COUNT(ms) / COUNT(DISTINCT player_id), 2) AS sessions_per_player,
       ROUND(AVG(ms) / 1000, 1) AS avg_active_seconds,
       COUNT(*) FILTER (WHERE ms < 60000) AS under_one_minute,
       COUNT(*) FILTER (WHERE ms >= 60000 AND ms < 300000) AS one_to_five_minutes,
       COUNT(*) FILTER (WHERE ms >= 300000 AND ms < 900000) AS five_to_fifteen_minutes,
       COUNT(*) FILTER (WHERE ms >= 900000) AS fifteen_minutes_or_more
FROM (SELECT DISTINCT platform FROM sessions) CROSS JOIN periods
LEFT JOIN sessions USING (platform, days)
GROUP BY platform, days ORDER BY platform, days;
