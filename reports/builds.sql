WITH sessions AS (
  SELECT platform, game_version, device, returning_player AS restored, player_id, session_id,
         MIN(properties ->> '$.loadMs') FILTER (WHERE event_type = 'game_ready') AS load_ms,
         SUM(CASE WHEN event_type = 'play_time' THEN properties ->> '$.activeMs' ELSE 0 END) AS active_ms,
         MAX(event_type = 'army_drawn') AS drew, MAX(event_type = 'settlement_captured') AS captured,
         MAX(event_type = 'game_error') AS error,
         SUM(properties ->> '$.frames') FILTER (WHERE event_type = 'performance_sample') AS frames,
         SUM(properties ->> '$.elapsedMs') FILTER (WHERE event_type = 'performance_sample') AS elapsed_ms,
         MIN(opened_at) AS opened
  FROM player_events JOIN player_openings USING (platform, player_id, session_id)
  WHERE imported = 0 AND event_type IN ('game_opened', 'game_ready', 'play_time', 'army_drawn',
                                        'settlement_captured', 'game_error', 'performance_sample')
  GROUP BY platform, game_version, device, restored, player_id, session_id
)
SELECT platform, game_version, device, restored, COUNT(DISTINCT player_id) AS players, COUNT(*) AS opens,
       COUNT(load_ms) AS ready, ROUND(AVG(load_ms)) AS avg_load_ms,
       COUNT(*) FILTER (WHERE active_ms > 0) AS active_sessions, ROUND(AVG(active_ms) / 1000, 1) AS avg_active_seconds,
       SUM(drew) AS drew_army, SUM(captured) AS captured_settlement, SUM(error) AS with_errors,
       COUNT(elapsed_ms) AS measured_sessions, ROUND(1000.0 * SUM(frames) / SUM(elapsed_ms), 1) AS fps
FROM sessions GROUP BY platform, game_version, device, restored
ORDER BY MAX(opened) DESC, platform, game_version, device, restored;
