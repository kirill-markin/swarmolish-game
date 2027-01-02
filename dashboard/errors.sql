WITH failures AS (
  SELECT event_id, occurred_at, platform, player_id, session_id, game_version AS build,
         properties ->> '$.kind' AS kind, properties ->> '$.exception' AS exception,
         properties ->> '$.stage' AS stage, properties ->> '$.frames[0].file' AS file,
         properties ->> '$.frames[0].line' AS line, properties ->> '$.frames[0].column' AS col
  FROM player_events
  WHERE event_type = 'game_error' AND (?6 = '' OR event_id = ?6) AND occurred_at >= ?1 AND occurred_at < ?2 AND occurred_at <= ?3
),
ranked AS (
  SELECT *, ROW_NUMBER() OVER (
    PARTITION BY build, kind, exception, stage, file, line, col ORDER BY occurred_at DESC, event_id DESC
  ) AS position
  FROM failures
)
SELECT build, kind, exception, stage, file, line, col,
       COUNT(*) AS occurrences, COUNT(DISTINCT platform || ':' || player_id) AS players,
       COUNT(DISTINCT platform || ':' || player_id || ':' || session_id) AS sessions,
       MAX(occurred_at) AS latest, MAX(event_id) FILTER (WHERE position = 1) AS id
FROM ranked
GROUP BY build, kind, exception, stage, file, line, col
ORDER BY players DESC, occurrences DESC, latest DESC, id
LIMIT ?4 OFFSET ?5;
