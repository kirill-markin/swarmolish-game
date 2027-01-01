WITH journey AS (
  SELECT platform, player_id, campaign_id, imported, event_type, properties ->> '$.site' AS site,
         FIRST_VALUE(campaign_id) OVER w AS first_campaign,
         FIRST_VALUE(returning_player = 0 AND imported = 0) OVER w AS fresh,
         ROW_NUMBER() OVER w AS position
  FROM player_events JOIN player_openings USING (platform, player_id, session_id)
  WHERE event_type IN ('game_opened', 'army_drawn', 'settlement_captured', 'upgrade_purchased')
  WINDOW w AS (PARTITION BY platform, player_id ORDER BY opened_at, session_id, event_seq, occurred_at, received_at, event_id)
),
draws AS (
  SELECT *, MIN(position) FILTER (WHERE event_type = 'army_drawn') OVER (PARTITION BY platform, player_id) AS drew
  FROM journey WHERE fresh AND campaign_id = first_campaign AND imported = 0
),
captures AS (
  SELECT *, MIN(position) FILTER (WHERE event_type = 'settlement_captured' AND position > drew)
            OVER (PARTITION BY platform, player_id) AS captured
  FROM draws
),
purchases AS (
  SELECT *, MAX(site) FILTER (WHERE position = captured) OVER w AS first_site,
         MIN(position) FILTER (WHERE event_type = 'upgrade_purchased' AND position > captured) OVER w AS upgraded
  FROM captures WINDOW w AS (PARTITION BY platform, player_id)
),
players AS (
  SELECT platform, player_id, drew, captured, upgraded,
         MIN(position) FILTER (WHERE event_type = 'settlement_captured' AND position > upgraded AND site <> first_site) AS second
  FROM purchases GROUP BY platform, player_id, drew, captured, upgraded
)
SELECT platform, COUNT(*) AS opened, COUNT(drew) AS drew_army, COUNT(captured) AS captured_settlement,
       COUNT(upgraded) AS bought_upgrade, COUNT(second) AS captured_another,
       ROUND(100.0 * COUNT(second) / COUNT(*), 1) AS activation_pct
FROM players GROUP BY platform;
