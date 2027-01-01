WITH sessions AS (
  SELECT e.platform, e.player_id, e.session_id, COUNT(*) AS events, MIN(e.occurred_at) AS first_event,
         MIN(e.occurred_at) FILTER (WHERE e.event_type = 'game_opened') AS opened_at,
         MAX(e.is_test OR e.source = 'kirill_test' OR e.is_debug OR e.event_type GLOB 'debug_*') AS qa,
         COUNT(p.event_id) AS player_rows,
         SUM(e.event_type = 'game_opened') AS opens,
         SUM(e.event_type = 'game_ready') AS ready,
         COUNT(e.event_seq) AS numbered,
         COUNT(DISTINCT e.event_seq) AS distinct_numbers, MAX(e.event_seq) AS last_number,
         COUNT(*) FILTER (WHERE e.event_type = 'game_opened' AND e.event_seq <> 1) AS late_open,
         MIN(e.event_seq) FILTER (WHERE e.is_debug OR e.event_type GLOB 'debug_*') AS first_debug,
         MAX(e.event_seq) FILTER (WHERE NOT e.is_debug) AS last_unmarked,
         MIN(e.campaign_id) <> MAX(e.campaign_id) OR MIN(e.game_version) <> MAX(e.game_version)
           OR MIN(e.schema_version) <> MAX(e.schema_version) AS mixed_context,
         MAX(CASE e.event_type
           WHEN 'session_activity' THEN MAX(e.properties ->> '$.interfaceMs', e.properties ->> '$.idleMs') > e.properties ->> '$.focusedMs'
           WHEN 'lesson_timing' THEN MAX(e.properties ->> '$.otherScreenMs', e.properties ->> '$.idleMs') > e.properties ->> '$.focusedMs'
           WHEN 'settlement_progress' THEN e.properties ->> '$.buildingsLeft' > e.properties ->> '$.buildingsTotal'
           WHEN 'brush_totals' THEN MAX(e.properties ->> '$.empty', e.properties ->> '$.range',
                 e.properties ->> '$.cap', e.properties ->> '$.cooldown') > e.properties ->> '$.attempts'
                 OR (e.properties ->> '$.attempts') - (e.properties ->> '$.empty') > (e.properties ->> '$.summoned')
           WHEN 'performance_sample' THEN e.properties ->> '$.slowFrames' > e.properties ->> '$.frames'
           ELSE 0 END) AS invalid_totals
  FROM events e LEFT JOIN player_events p ON p.event_id = e.event_id
  GROUP BY e.platform, e.player_id, e.session_id
),
battles AS (
  SELECT platform, player_id, session_id, event_type,
         LAG(event_type) OVER (
           PARTITION BY qa, platform, player_id, campaign_id, properties ->> '$.site'
           ORDER BY occurred_at, opened_at, session_id, event_seq
         ) AS previous
  FROM events JOIN sessions USING (platform, player_id, session_id)
  WHERE event_type IN ('settlement_attempt_started', 'settlement_attempt_ended', 'settlement_progress')
),
unmatched AS (
  SELECT DISTINCT platform, player_id, session_id
  FROM battles WHERE event_type <> 'settlement_attempt_started'
    AND (previous IS NULL OR previous = 'settlement_attempt_ended')
)
SELECT s.platform, CASE WHEN qa THEN 'qa' ELSE 'players' END AS traffic,
       COUNT(*) AS sessions, SUM(events) AS events, SUM(numbered > 0) AS sequenced_sessions,
       SUM(opens = 0) AS warning_missing_open,
       COUNT(*) FILTER (WHERE last_number > distinct_numbers) AS warning_sequence_gap,
       COUNT(u.session_id) AS warning_battle_without_start,
       SUM(opens > 1) AS violation_repeated_open, SUM(ready > 1) AS violation_repeated_ready,
       SUM(late_open > 0) AS violation_open_order,
       SUM(numbered > distinct_numbers) AS violation_repeated_sequence,
       SUM(mixed_context) AS violation_mixed_context,
       SUM(invalid_totals) AS violation_invalid_totals,
       COUNT(*) FILTER (WHERE first_debug <= last_unmarked) AS violation_debug_flag,
       SUM(qa AND player_rows > 0) AS violation_test_leak
FROM sessions s LEFT JOIN unmatched u USING (platform, player_id, session_id)
/* dashboard:session */
GROUP BY s.platform, qa ORDER BY s.platform, qa;
