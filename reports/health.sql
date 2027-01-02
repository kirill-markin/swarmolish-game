SELECT platform, game_version, device, event_type, properties ->> '$.kind' AS error_kind,
       properties ->> '$.code' AS graphics_code, properties ->> '$.outcome' AS graphics_outcome,
       COUNT(*) AS samples, COUNT(DISTINCT player_id) AS players,
       COUNT(DISTINCT session_id) AS sessions,
       ROUND(1000.0 * SUM(properties ->> '$.frames') / SUM(properties ->> '$.elapsedMs'), 1) AS fps,
       COUNT(*) FILTER (WHERE properties ->> '$.fps' < 30) AS samples_below_30_fps,
       SUM(properties ->> '$.slowFrames') AS slow_frames,
       MAX(properties ->> '$.maxFrameMs') AS max_frame_ms
FROM player_events
WHERE event_type IN ('game_error', 'graphics_startup', 'performance_sample')
GROUP BY platform, game_version, device, event_type, error_kind, graphics_code, graphics_outcome
ORDER BY samples DESC;
