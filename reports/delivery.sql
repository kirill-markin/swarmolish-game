WITH sequences AS (
  SELECT platform, game_version,
         COUNT(*) AS received, MAX(event_seq) - COUNT(DISTINCT event_seq) AS missing,
         COUNT(*) - COUNT(DISTINCT event_seq) AS repeated
  FROM player_events
  WHERE event_seq IS NOT NULL AND event_type NOT IN ('site_view', 'site_play')
  GROUP BY platform, game_version, player_id, session_id
)
SELECT platform, game_version, COUNT(*) AS sessions, SUM(received) AS received_events,
       COUNT(*) FILTER (WHERE missing > 0) AS sessions_with_gaps,
       SUM(missing) AS missing_numbers, SUM(repeated) AS repeated_numbers
FROM sequences
GROUP BY platform, game_version
ORDER BY missing_numbers DESC, sessions DESC;
