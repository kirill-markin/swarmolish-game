WITH days(n) AS (SELECT 1 UNION SELECT 7 UNION SELECT 30 UNION SELECT CAST(?1 AS INTEGER)),
active AS (
  SELECT DISTINCT platform, player_id, occurred_at / 86400000 AS day
  FROM player_events JOIN player_openings USING (platform, player_id, session_id)
  WHERE imported = 0 AND event_type = 'play_time' AND properties ->> '$.activeMs' > 0
),
cohorts AS (
  SELECT platform, player_id, MIN(day) AS first_day FROM active GROUP BY platform, player_id
)
SELECT c.platform, date(first_day * 86400, 'unixepoch') AS cohort_utc, n AS day_number,
       COUNT(*) AS players, COUNT(a.day) AS retained,
       ROUND(100.0 * COUNT(a.day) / COUNT(*), 1) AS retention_pct
FROM cohorts AS c JOIN days ON first_day + n < unixepoch('now') / 86400
  /* dashboard:cohort */
LEFT JOIN active AS a ON a.platform = c.platform AND a.player_id = c.player_id AND a.day = first_day + n
GROUP BY c.platform, first_day, n
ORDER BY first_day + n DESC, first_day DESC, c.platform
LIMIT ?2 OFFSET ?3;
