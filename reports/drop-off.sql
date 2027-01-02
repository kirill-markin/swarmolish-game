WITH observations AS (
  SELECT platform, player_id, session_id, imported, opened_at, occurred_at, received_at,
         event_seq, event_id, event_type, properties,
         CASE WHEN event_type = 'session_snapshot' THEN 'snapshot'
              WHEN event_type IN ('army_drawn', 'spell_cast', 'upgrade_purchased', 'menu_opened', 'menu_closed',
                                  'tool_selected', 'brush_width_changed', 'armageddon_mode_changed',
                                  'upgrade_goal_changed', 'upgrade_goal_focused',
                                  'lesson_skipped', 'journal_tab_selected', 'conquest_faction_changed', 'settlement_focused',
                                  'bestiary_category_selected', 'bestiary_navigation', 'quest_tracking_changed', 'quest_target_focused',
                                  'audio_changed', 'music_regenerated', 'player_color_changed',
                                  'campaign_reset', 'campaign_continued',
                                  'save_imported', 'save_exported')
                OR (event_type = 'kingdom_action' AND properties ->> '$.kind' NOT IN ('autoFound', 'secondLife'))
                OR (event_type = 'wizard_order' AND properties ->> '$.outcome' IN ('accepted', 'added', 'replaced'))
                OR (event_type = 'game_paused' AND properties ->> '$.reason' = 'manual') THEN 'action' END AS kind
  FROM player_events JOIN player_openings USING (platform, player_id, session_id)
),
ranked AS (
  SELECT *, ROW_NUMBER() OVER (
    PARTITION BY platform, player_id, session_id, kind
    ORDER BY event_seq DESC, occurred_at DESC, received_at DESC, event_id
  ) AS position
  FROM observations
),
visits AS (
  SELECT platform, player_id, session_id, imported, opened_at,
         MAX(received_at) AS last_receipt, MAX(occurred_at) AS last_event,
         MAX(event_type = 'play_time' AND properties ->> '$.activeMs' > 0) AS active,
         MAX(event_type) FILTER (WHERE kind = 'action' AND position = 1) AS last_action,
         MAX(properties) FILTER (WHERE kind = 'action' AND position = 1) AS detail,
         MAX(properties) FILTER (WHERE kind = 'snapshot' AND position = 1) AS snapshot
  FROM ranked GROUP BY platform, player_id, session_id, imported, opened_at
),
history AS (
  SELECT *, MAX(opened_at) OVER player AS latest_open,
         MAX(opened_at) FILTER (WHERE active) OVER player AS latest_active_open
  FROM visits WINDOW player AS (PARTITION BY platform, player_id)
)
SELECT platform, imported, last_action,
       COALESCE(detail ->> '$.tool', detail ->> '$.menu', detail ->> '$.spell', detail ->> '$.reward',
                detail ->> '$.outcome', detail ->> '$.quest', detail ->> '$.lesson', detail ->> '$.tab',
                detail ->> '$.category', detail ->> '$.destination', detail ->> '$.kind', detail ->> '$.reason',
                detail ->> '$.rows', detail ->> '$.impacts', detail ->> '$.faction', detail ->> '$.color') AS action_detail,
       snapshot ->> '$.lastAction' AS last_intent, snapshot ->> '$.screen' AS screen, snapshot ->> '$.lesson' AS lesson,
       COUNT(*) AS sessions, COUNT(DISTINCT player_id) AS players,
       COUNT(*) FILTER (WHERE latest_open > opened_at AND latest_open >= last_event) AS reopened,
       COUNT(*) FILTER (WHERE latest_active_open > opened_at AND latest_active_open >= last_event) AS played_again
FROM history WHERE last_receipt <= unixepoch('now', '-30 minutes') * 1000
GROUP BY platform, imported, last_action, action_detail, last_intent, screen, lesson
ORDER BY sessions DESC, platform, imported, last_action, action_detail, last_intent, screen, lesson;
