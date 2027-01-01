WITH visits AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY platform, player_id ORDER BY opened_at, session_id) AS visit
  FROM player_openings
),
starts AS (
  SELECT platform, player_id,
         MIN(occurred_at) FILTER (WHERE event_type = 'game_ready') AS ready,
         MIN(occurred_at) FILTER (WHERE event_type = 'army_drawn') AS drew,
         MIN(occurred_at) FILTER (WHERE event_type = 'building_destroyed') AS destroyed,
         MIN(occurred_at) FILTER (WHERE event_type = 'settlement_captured') AS captured,
         COUNT(*) FILTER (WHERE event_type = 'settlement_captured') AS captures,
         COUNT(*) FILTER (WHERE (event_type = 'menu_opened' AND properties ->> '$.menu' = 'upgrades')
                             OR (event_type = 'journal_tab_selected' AND properties ->> '$.tab' = 'upgrades')) AS upgrade_views,
         COUNT(*) FILTER (WHERE event_type = 'upgrade_purchased') AS upgrades,
         COUNT(*) FILTER (WHERE event_type = 'menu_opened' AND properties ->> '$.menu' = 'journal') AS journals,
         COUNT(*) FILTER (WHERE event_type = 'quest_tracking_changed' AND properties ->> '$.starred' = 1) AS stars,
         COUNT(*) FILTER (WHERE event_type = 'quest_completed') AS quests,
         opened_at
  FROM visits JOIN player_events USING (platform, player_id, session_id)
  WHERE visit = 1 AND imported = 0 AND returning_player = 0
  GROUP BY platform, player_id, opened_at
)
SELECT platform, COUNT(*) AS opened, COUNT(ready) AS ready, COUNT(drew) AS drew_army,
       COUNT(destroyed) AS destroyed_building, COUNT(captured) AS captured_settlement,
       COUNT(*) FILTER (WHERE captures >= 2) AS captured_two,
       COUNT(*) FILTER (WHERE upgrade_views > 0) AS opened_upgrades,
       COUNT(*) FILTER (WHERE upgrades > 0) AS bought_upgrade,
       COUNT(*) FILTER (WHERE journals > 0) AS opened_journal,
       COUNT(*) FILTER (WHERE stars > 0) AS starred_quest,
       COUNT(*) FILTER (WHERE quests > 0) AS completed_quest,
       ROUND(AVG(drew - opened_at) / 1000, 1) AS avg_seconds_to_draw,
       ROUND(AVG(captured - opened_at) / 1000, 1) AS avg_seconds_to_capture
FROM starts GROUP BY platform;
