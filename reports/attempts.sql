WITH battles AS (
  SELECT platform, imported, player_id, game_version, event_type,
         properties ->> '$.site' AS site, properties ->> '$.kind' AS kind,
         properties ->> '$.difficulty' AS difficulty,
         SUM(event_type = 'settlement_attempt_started') OVER battle AS attempt,
         LEAD(properties ->> '$.outcome') OVER battle AS outcome
  FROM player_events JOIN player_openings USING (platform, player_id, session_id)
  WHERE event_type IN ('settlement_attempt_started', 'settlement_attempt_ended')
  WINDOW battle AS (
    PARTITION BY platform, player_id, campaign_id, properties ->> '$.site'
    ORDER BY occurred_at, opened_at, session_id, event_seq ROWS UNBOUNDED PRECEDING
  )
)
SELECT platform, imported, game_version, site, kind, difficulty,
       COUNT(DISTINCT player_id) AS players, COUNT(*) AS attempts,
       COUNT(*) FILTER (WHERE attempt > 1) AS retries,
       COUNT(*) FILTER (WHERE outcome = 'victory') AS victories,
       COUNT(*) FILTER (WHERE outcome = 'retreat') AS retreats,
       COUNT(*) FILTER (WHERE outcome IS NULL) AS unfinished
FROM battles WHERE event_type = 'settlement_attempt_started'
GROUP BY platform, imported, game_version, site, kind, difficulty
ORDER BY attempts DESC, site;
