WITH sessions AS (
  SELECT platform, player_id, session_id, device, game_version, source,
         MAX(properties ->> '$.faction') FILTER (WHERE event_type = 'game_opened') AS faction,
         MAX(properties ->> '$.method' = 'keyboard') AS keyboard,
         MAX(properties ->> '$.method' = 'mouse') AS mouse,
         MAX(properties ->> '$.method' = 'touch') AS touch,
         MAX(properties ->> '$.method' = 'pen') AS pen,
         MAX(properties ->> '$.imported') FILTER (WHERE event_type = 'game_opened') AS imported,
         MAX(properties ->> '$.returning') FILTER (WHERE event_type = 'game_opened') AS restored,
         MIN(properties ->> '$.loadMs') FILTER (WHERE event_type = 'game_ready') AS load_ms,
         COUNT(*) FILTER (WHERE event_type = 'game_paused') AS pauses,
         COUNT(*) FILTER (WHERE event_type = 'game_resumed') AS resumes,
         SUM(event_type = 'session_foregrounded') FILTER (WHERE schema_version >= 5) AS returns,
         SUM(properties ->> '$.focusedMs') FILTER (WHERE event_type = 'session_activity') AS focused_ms,
         SUM(properties ->> '$.interfaceMs') AS interface_ms,
         SUM(properties ->> '$.idleMs') FILTER (WHERE event_type = 'session_activity') AS idle_ms,
         SUM(CASE WHEN event_type = 'play_time' THEN properties ->> '$.activeMs' ELSE 0 END) AS active_ms
  FROM player_events
  WHERE event_type IN ('control_used', 'game_opened', 'game_ready', 'play_time', 'game_paused', 'game_resumed',
                       'session_activity', 'session_foregrounded')
  GROUP BY platform, player_id, session_id, device, game_version, source
  HAVING imported IS NOT NULL
)
SELECT platform, source, device, game_version, imported, restored, faction,
       SUM(keyboard) AS keyboard_sessions, SUM(mouse) AS mouse_sessions,
       SUM(touch) AS touch_sessions, SUM(pen) AS pen_sessions,
       COUNT(DISTINCT player_id) AS players, COUNT(DISTINCT player_id) FILTER (WHERE active_ms > 0) AS active_players,
       COUNT(*) AS opens, COUNT(load_ms) AS ready, SUM(pauses) AS pauses, SUM(resumes) AS resumes,
       ROUND(AVG(load_ms)) AS avg_load_ms, COUNT(*) FILTER (WHERE active_ms > 0) AS active_sessions,
       COUNT(*) FILTER (WHERE active_ms >= 60000) AS played_one_minute,
       ROUND(AVG(active_ms) / 1000, 1) AS avg_active_seconds,
       SUM(returns) AS foreground_returns, COUNT(focused_ms) AS measured_sessions,
       ROUND(AVG(focused_ms) / 1000, 1) AS avg_focused_seconds,
       ROUND(AVG(interface_ms) / 1000, 1) AS avg_interface_seconds,
       ROUND(AVG(idle_ms) / 1000, 1) AS avg_idle_seconds
FROM sessions
GROUP BY platform, source, device, game_version, imported, restored, faction
ORDER BY opens DESC;
