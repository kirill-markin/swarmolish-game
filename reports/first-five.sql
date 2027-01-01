WITH visits AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY platform, player_id ORDER BY opened_at, session_id) AS visit
  FROM player_openings
),
starts AS (
  SELECT platform, player_id, session_id, opened_at
  FROM visits WHERE visit = 1 AND imported = 0 AND returning_player = 0
    AND opened_at <= 1000 * unixepoch('now') - 300000
),
minutes(minute) AS (VALUES (1), (2), (3), (4), (5)),
activity AS (
  SELECT platform, player_id, minute,
         MAX(event_type = 'game_ready') AS ready,
         MAX(event_type = 'play_time') AS played,
         MAX(event_type = 'army_drawn') AS drew, MAX(event_type = 'lesson_completed') AS learned,
         MAX(event_type = 'settlement_captured') AS captured,
         MAX(event_type = 'upgrade_purchased') AS upgraded, MAX(event_type = 'game_error') AS error
  FROM starts JOIN player_events USING (platform, player_id, session_id)
  JOIN minutes ON CASE WHEN event_type = 'play_time' THEN
    occurred_at > opened_at + (minute - 1) * 60000
    AND occurred_at - (properties ->> '$.activeMs') < opened_at + minute * 60000
    AND properties ->> '$.activeMs' > 0
  ELSE occurred_at >= opened_at + (minute - 1) * 60000 AND occurred_at < opened_at + minute * 60000 END
  WHERE occurred_at >= opened_at AND event_type IN ('game_ready', 'play_time', 'army_drawn', 'lesson_completed',
                                                  'settlement_captured', 'upgrade_purchased', 'game_error')
  GROUP BY platform, player_id, minute
)
SELECT platform, minute, COUNT(*) AS first_visits,
       COUNT(*) FILTER (WHERE ready) AS ready, COUNT(*) FILTER (WHERE played) AS active_players,
       COUNT(*) FILTER (WHERE drew) AS drew_army, COUNT(*) FILTER (WHERE learned) AS completed_lesson,
       COUNT(*) FILTER (WHERE captured) AS captured_settlement, COUNT(*) FILTER (WHERE upgraded) AS bought_upgrade,
       COUNT(*) FILTER (WHERE error) AS with_errors
FROM starts CROSS JOIN minutes LEFT JOIN activity USING (platform, player_id, minute)
GROUP BY platform, minute ORDER BY platform, minute;
