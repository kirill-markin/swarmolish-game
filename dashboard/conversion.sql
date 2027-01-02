WITH activity AS MATERIALIZED (
  SELECT player_id, session_id, event_id, occurred_at, event_type, properties
  FROM player_events
  WHERE platform = 'website' AND occurred_at >= CAST(?1 AS INTEGER) AND occurred_at <= CAST(?3 AS INTEGER)
    AND event_type IN ('site_view', 'site_play', 'game_opened', 'play_time')
),
games AS (
  SELECT player_id, session_id,
         MAX(properties ->> '$.playClick') FILTER (WHERE event_type = 'game_opened') AS click_id,
         MIN(occurred_at) FILTER (WHERE event_type = 'game_opened') AS opened_at,
         MAX(occurred_at) FILTER (WHERE event_type = 'play_time' AND properties ->> '$.activeMs' > 0) AS played_at
  FROM activity
  WHERE event_type = 'play_time' OR (event_type = 'game_opened' AND properties ->> '$.imported' = 0)
  GROUP BY player_id, session_id
  HAVING click_id <> ''
),
views AS (
  SELECT player_id, session_id, properties ->> '$.page' AS page, MIN(occurred_at) AS viewed_at
  FROM activity WHERE event_type = 'site_view' AND occurred_at < CAST(?2 AS INTEGER)
  GROUP BY player_id, session_id, page
),
visits AS (
  SELECT v.page, v.player_id, v.session_id, COUNT(DISTINCT c.event_id) AS clicks,
         MAX(g.opened_at IS NOT NULL) AS opened, MAX(g.played_at >= g.opened_at) AS played
  FROM views v
  LEFT JOIN activity c ON c.event_type = 'site_play' AND c.player_id = v.player_id AND c.session_id = v.session_id
    AND c.properties ->> '$.page' = v.page AND c.occurred_at >= v.viewed_at
  LEFT JOIN games g ON g.player_id = v.player_id AND g.click_id = c.event_id AND g.opened_at >= c.occurred_at
  GROUP BY v.page, v.player_id, v.session_id
),
pages(page) AS (VALUES ('landing'), ('bestiary'))
SELECT page, COUNT(session_id) AS views, COALESCE(SUM(clicks), 0) AS clicks,
       COUNT(*) FILTER (WHERE clicks > 0) AS clicked, COUNT(*) FILTER (WHERE opened) AS opened,
       COUNT(*) FILTER (WHERE played) AS played
FROM pages LEFT JOIN visits USING (page)
GROUP BY page ORDER BY page = 'bestiary'
