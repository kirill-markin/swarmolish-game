WITH battles AS (
  SELECT platform, imported, player_id, campaign_id, game_version, event_type, properties,
         properties ->> '$.site' AS site, properties ->> '$.kind' AS kind,
         properties ->> '$.difficulty' AS difficulty,
         SUM(event_type = 'settlement_attempt_started') OVER battle AS attempt,
         ROW_NUMBER() OVER battle AS position
  FROM player_events JOIN player_openings USING (platform, player_id, session_id)
  WHERE event_type IN ('settlement_attempt_started', 'settlement_attempt_ended', 'settlement_progress')
  WINDOW battle AS (
    PARTITION BY platform, player_id, campaign_id, properties ->> '$.site'
    ORDER BY occurred_at, opened_at, session_id, event_seq ROWS UNBOUNDED PRECEDING
  )
),
attempts AS (
  SELECT *, FIRST_VALUE(properties) OVER (
    PARTITION BY platform, player_id, campaign_id, site, attempt
    ORDER BY CASE WHEN event_type = 'settlement_attempt_ended' THEN position END NULLS LAST, position DESC
  ) AS result
  FROM battles
)
SELECT platform, imported, game_version, site, kind, difficulty,
       COUNT(DISTINCT player_id) AS players, COUNT(*) AS attempts,
       COUNT(*) FILTER (WHERE attempt > 1) AS retries,
       COUNT(*) FILTER (WHERE result ->> '$.outcome' = 'victory') AS victories,
       COUNT(*) FILTER (WHERE result ->> '$.outcome' = 'retreat') AS retreats,
       COUNT(*) FILTER (WHERE result ->> '$.outcome' IS NULL) AS unfinished,
       COUNT(result ->> '$.buildingsLeft') AS unfinished_with_progress,
       ROUND(AVG(result ->> '$.buildingsLeft'), 1) AS avg_buildings_left,
       ROUND(AVG(result ->> '$.buildingsTotal'), 1) AS avg_buildings_total,
       ROUND(AVG(result ->> '$.defendersLeft'), 1) AS avg_defenders_left
FROM attempts WHERE event_type = 'settlement_attempt_started'
GROUP BY platform, imported, game_version, site, kind, difficulty
ORDER BY attempts DESC, site;
