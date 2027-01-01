SELECT platform, imported, game_version, event_type,
       COALESCE(properties ->> '$.lesson', properties ->> '$.spell', properties ->> '$.kind',
                properties ->> '$.reason', properties ->> '$.menu', properties ->> '$.tab',
                properties ->> '$.category', properties ->> '$.quest') AS kind,
       properties ->> '$.starred' AS starred,
       properties ->> '$.difficulty' AS difficulty, properties ->> '$.reward' AS reward,
       ROUND(AVG(properties ->> '$.percent'), 1) AS avg_volume_after_change,
       ROUND(AVG(properties ->> '$.focusedMs') / 1000, 1) AS avg_menu_focused_seconds,
       COUNT(DISTINCT player_id) AS players, COUNT(*) AS actions,
       SUM(properties ->> '$.points') AS points_earned, SUM(properties ->> '$.cost') AS points_spent,
       ROUND(AVG(properties ->> '$.balance'), 1) AS avg_balance_after_capture,
       ROUND(AVG(properties ->> '$.owned'), 1) AS avg_settlements_at_death,
       SUM(properties ->> '$.count') AS troops_erased,
       SUM(properties ->> '$.pans') AS pans, SUM(properties ->> '$.zooms') AS zooms,
       SUM(properties ->> '$.overviewEntries') AS overview_entries
FROM player_events JOIN player_openings USING (platform, player_id, session_id)
WHERE event_type IN ('settlement_captured', 'upgrade_purchased', 'spell_cast', 'wizard_died',
                     'lesson_started', 'lesson_completed', 'lesson_skipped', 'game_paused', 'session_backgrounded',
                     'menu_opened', 'menu_closed', 'session_foregrounded', 'campaign_reset', 'troops_erased', 'camera_activity',
                     'journal_tab_selected', 'bestiary_category_selected',
                     'quest_tracking_changed', 'quest_target_focused', 'quest_completed',
                     'audio_changed', 'music_regenerated', 'save_imported', 'save_exported')
GROUP BY platform, imported, game_version, event_type, kind, starred, difficulty, reward
ORDER BY actions DESC;
