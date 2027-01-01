WITH observations AS MATERIALIZED (
  SELECT platform, imported, player_id, campaign_id, game_version, occurred_at, event_type, properties,
         opened_at, session_id, event_seq, event_id
  FROM player_events JOIN player_openings USING (platform, player_id, session_id)
  WHERE event_type IN ('settlement_attempt_started', 'settlement_attempt_ended', 'settlement_progress', 'play_time')
),
battles AS (
  SELECT platform, imported, player_id, campaign_id, game_version, occurred_at, event_type, properties,
         properties ->> '$.site' AS site,
         ROW_NUMBER() OVER battle AS position,
         SUM(event_type = 'settlement_attempt_started') OVER battle AS starts,
         event_type = 'settlement_attempt_started'
           OR LAG(event_type, 1, 'settlement_attempt_ended') OVER battle = 'settlement_attempt_ended' AS begins
  FROM observations WHERE event_type <> 'play_time'
  WINDOW battle AS (
    PARTITION BY platform, player_id, campaign_id, properties ->> '$.site'
    ORDER BY occurred_at, opened_at, session_id, event_seq, event_id ROWS UNBOUNDED PRECEDING
  )
),
groups AS (
  SELECT *, SUM(begins) OVER (
    PARTITION BY platform, player_id, campaign_id, site ORDER BY position
  ) AS attempt
  FROM battles
),
outcomes AS (
  SELECT *, FIRST_VALUE(properties) OVER latest AS result,
         FIRST_VALUE(occurred_at) OVER latest AS last_at
  FROM groups
  WINDOW latest AS (PARTITION BY platform, player_id, campaign_id, site, attempt ORDER BY position DESC)
),
attempts AS (
  SELECT platform, imported, game_version, player_id, campaign_id, site, attempt, starts, result,
         properties ->> '$.kind' AS kind, properties ->> '$.difficulty' AS difficulty,
         CASE WHEN event_type = 'settlement_attempt_started' THEN 'started' ELSE 'resumed_without_start' END AS origin,
         CASE WHEN event_type = 'settlement_attempt_started' THEN occurred_at END AS started_at,
         CASE WHEN result ->> '$.outcome' IS NOT NULL THEN last_at END AS ended_at
  FROM outcomes WHERE begins /* dashboard:attempt */
),
play AS (
  SELECT platform, player_id, campaign_id, occurred_at AS until_ms,
         MAX(opened_at, occurred_at - (properties ->> '$.activeMs')) AS from_ms
  FROM observations
  WHERE event_type = 'play_time' AND properties ->> '$.activeMs' > 0
),
-- Count overlapping intervals from simultaneous tabs only once.
intervals AS (
  SELECT *, MAX(until_ms) OVER (
    PARTITION BY platform, player_id, campaign_id ORDER BY from_ms, until_ms ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
  ) AS previous_end
  FROM play
),
measured AS (
  SELECT a.*, SUM(MIN(ended_at, until_ms) - MAX(started_at, from_ms, IFNULL(previous_end, from_ms))) AS active_ms
  FROM attempts AS a LEFT JOIN intervals AS i
    ON i.platform = a.platform AND i.player_id = a.player_id AND i.campaign_id = a.campaign_id
    AND started_at < ended_at AND until_ms > started_at AND from_ms < ended_at
    AND (previous_end IS NULL OR (previous_end < until_ms AND previous_end < ended_at))
  GROUP BY a.platform, a.player_id, a.campaign_id, a.site, a.attempt
)
SELECT platform, imported, game_version, site, kind, difficulty, origin,
       COUNT(DISTINCT player_id) AS players, COUNT(*) AS attempts,
       COUNT(*) FILTER (WHERE starts > 1 AND origin = 'started') AS retries,
       COUNT(*) FILTER (WHERE result ->> '$.outcome' = 'victory') AS victories,
       COUNT(*) FILTER (WHERE result ->> '$.outcome' = 'retreat') AS retreats,
       COUNT(*) FILTER (WHERE result ->> '$.outcome' IS NULL) AS unfinished,
       COUNT(ended_at - started_at) AS timed_attempts,
       ROUND(AVG(ended_at - started_at) / 1000, 1) AS avg_wall_seconds,
       COUNT(active_ms) AS active_samples,
       ROUND(AVG(active_ms) / 1000, 1) AS avg_observed_active_seconds,
       COUNT(result ->> '$.buildingsLeft') AS unfinished_with_progress,
       ROUND(AVG(result ->> '$.buildingsLeft'), 1) AS avg_buildings_left,
       ROUND(AVG(result ->> '$.buildingsTotal'), 1) AS avg_buildings_total,
       ROUND(AVG(result ->> '$.defendersLeft'), 1) AS avg_defenders_left
FROM measured
GROUP BY platform, imported, game_version, site, kind, difficulty, origin
ORDER BY attempts DESC, site;
