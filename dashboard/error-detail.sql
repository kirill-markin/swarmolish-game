SELECT f.game_version AS build, f.platform, f.device, f.properties ->> '$.browser' AS browser,
       f.properties ->> '$.os' AS os, f.properties ->> '$.lastAction' AS last_action,
       COALESCE(f.properties ->> '$.frames', '[]') AS frames,
       (SELECT json_group_array(event_type) FROM (
          SELECT e.event_type FROM events e
          WHERE e.platform = f.platform AND e.player_id = f.player_id AND e.session_id = f.session_id
            AND CASE WHEN f.event_seq IS NOT NULL THEN e.event_seq < f.event_seq
                     ELSE e.occurred_at < f.occurred_at END
            AND e.event_type NOT IN ('play_time', 'session_activity', 'session_snapshot', 'performance_sample',
                                     'combat_totals', 'settlement_progress', 'game_error')
          ORDER BY e.event_seq DESC, e.occurred_at DESC, e.received_at DESC, e.event_id DESC LIMIT 8
       )) AS actions
FROM player_events f
WHERE f.event_type = 'game_error' AND f.occurred_at >= ?1 AND f.occurred_at < ?2
  AND f.occurred_at <= ?3 AND f.event_id = ?4;
