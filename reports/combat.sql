SELECT platform, imported, game_version, counts.key AS counter,
       COUNT(DISTINCT player_id) AS players, SUM(counts.value) AS total
FROM player_events JOIN player_openings USING (platform, player_id, session_id),
     json_each(properties, '$.counts') AS counts
WHERE event_type = 'combat_totals'
GROUP BY platform, imported, game_version, counts.key
ORDER BY total DESC;
