WITH snapshots AS (
  SELECT platform, imported, game_version, player_id, properties,
         ROW_NUMBER() OVER (PARTITION BY platform, player_id, session_id ORDER BY event_seq DESC) AS position
  FROM player_events JOIN player_openings USING (platform, player_id, session_id)
  WHERE event_type = 'session_snapshot'
)
SELECT platform, imported, game_version, properties ->> '$.screen' AS screen,
       properties ->> '$.lesson' AS lesson, properties ->> '$.questTracked' AS quest_tracked,
       COUNT(*) AS sessions, COUNT(DISTINCT player_id) AS players,
       ROUND(AVG(properties ->> '$.owned'), 1) AS avg_owned,
       ROUND(AVG(properties ->> '$.points'), 1) AS avg_points
FROM snapshots WHERE position = 1
GROUP BY platform, imported, game_version, screen, lesson, quest_tracked
ORDER BY sessions DESC;
