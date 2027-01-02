SELECT properties ->> '$.code' AS code,
       COUNT(*) FILTER (WHERE properties ->> '$.outcome' = 'failed') AS failed,
       COUNT(*) FILTER (WHERE properties ->> '$.outcome' = 'retry_failed') AS retry_failed,
       COUNT(*) FILTER (WHERE properties ->> '$.outcome' = 'recovered') AS recovered
FROM player_events
WHERE event_type = 'graphics_startup' AND occurred_at >= ?1 AND occurred_at < ?2 AND occurred_at <= ?3
GROUP BY code ORDER BY code;
