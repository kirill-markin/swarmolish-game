WITH RECURSIVE
bounds AS (
  SELECT CAST(?1 AS INTEGER) / 86400000 AS start_day, CAST(?2 AS INTEGER) / 86400000 AS end_day,
         CAST(?3 AS INTEGER) / 86400000 AS today
),
periods(label, first_day, until_day) AS (
  SELECT 'current', start_day, end_day FROM bounds
  UNION ALL SELECT 'previous', 2 * start_day - end_day, start_day FROM bounds
),
calendar(label, day, until_day) AS (
  SELECT * FROM periods
  UNION ALL SELECT label, day + 1, until_day FROM calendar WHERE day + 1 < until_day
),
-- Each selected date contributes to its own trend point and to the overall total.
buckets AS (
  SELECT label, day FROM calendar
  UNION ALL SELECT date(day * 86400, 'unixepoch'), day FROM calendar WHERE label = 'current'
),
visits AS (
  SELECT platform, player_id, session_id, opened_at / 86400000 AS day, returning_player,
         ROW_NUMBER() OVER (PARTITION BY platform, player_id ORDER BY opened_at, session_id) AS visit
  FROM player_openings WHERE imported = 0 AND opened_at <= CAST(?3 AS INTEGER)
),
journey AS (
  SELECT platform, player_id, day, returning_player, event_type, properties ->> '$.site' AS site,
         MAX(event_type = 'army_drawn') OVER (
           PARTITION BY platform, player_id ORDER BY event_seq, occurred_at, received_at, event_id
           ROWS UNBOUNDED PRECEDING
         ) AS drew
  FROM visits JOIN player_events USING (platform, player_id, session_id)
  WHERE visit = 1 AND day >= (SELECT MIN(first_day) FROM periods) AND day < (SELECT end_day FROM bounds)
    AND event_type IN ('game_opened', 'army_drawn', 'settlement_captured') AND occurred_at <= CAST(?3 AS INTEGER)
),
first_visits AS (
  SELECT platform, player_id, day, returning_player = 0 AS fresh, MAX(drew) AS drew,
         COUNT(DISTINCT site) FILTER (WHERE drew AND event_type = 'settlement_captured') AS sites
  FROM journey GROUP BY platform, player_id, day, returning_player
),
funnel AS (
  SELECT label, COUNT(*) AS new_players, COUNT(*) FILTER (WHERE fresh) AS opened,
         COUNT(*) FILTER (WHERE fresh AND drew) AS drew,
         COUNT(*) FILTER (WHERE fresh AND sites >= 1) AS captured,
         COUNT(*) FILTER (WHERE fresh AND sites >= 2) AS captured_two
  FROM buckets JOIN first_visits USING (day) GROUP BY label
),
play AS (
  SELECT platform, player_id, session_id, occurred_at / 86400000 AS day, SUM(properties ->> '$.activeMs') AS ms
  FROM player_events JOIN visits USING (platform, player_id, session_id)
  WHERE event_type = 'play_time' AND properties ->> '$.activeMs' > 0 AND occurred_at <= CAST(?3 AS INTEGER)
  GROUP BY platform, player_id, session_id, occurred_at / 86400000
),
sessions AS (
  SELECT label, platform, player_id, session_id, SUM(ms) AS ms,
         ROW_NUMBER() OVER (PARTITION BY label ORDER BY SUM(ms)) AS position,
         COUNT(*) OVER (PARTITION BY label) AS total,
         ROW_NUMBER() OVER (PARTITION BY label, platform, player_id) AS visit
  FROM play JOIN buckets USING (day) GROUP BY label, platform, player_id, session_id
),
engagement AS (
  SELECT label, COUNT(*) FILTER (WHERE visit = 1) AS players,
         ROUND(1.0 * COUNT(*) / COUNT(*) FILTER (WHERE visit = 1), 2) AS sessions_per_player,
         ROUND(AVG(ms) / 1000, 1) AS avg_seconds,
         ROUND(AVG(ms) FILTER (WHERE position IN ((total + 1) / 2, (total + 2) / 2)) / 1000, 1) AS median_seconds
  FROM sessions GROUP BY label
),
active AS (
  SELECT platform, player_id, day, MIN(day) OVER (PARTITION BY platform, player_id) AS cohort
  FROM play GROUP BY platform, player_id, day
),
last_play AS (
  SELECT label, platform, player_id, until_day - MAX(day) AS days_since
  FROM periods JOIN active ON day >= until_day - 30 AND day < until_day
  GROUP BY label, platform, player_id, until_day
),
audience AS (
  SELECT label, COUNT(*) FILTER (WHERE days_since = 1) AS dau,
         COUNT(*) FILTER (WHERE days_since <= 7) AS wau, COUNT(*) AS mau
  FROM last_play GROUP BY label
),
return_days(n) AS (VALUES (1), (7), (30)),
returns AS (
  SELECT label, n, platform, player_id, MAX(day = cohort + n) AS retained
  FROM active CROSS JOIN return_days JOIN periods ON cohort + n >= first_day AND cohort + n < until_day
  WHERE cohort + n < (SELECT today FROM bounds)
  GROUP BY label, n, platform, player_id
),
retention AS (
  SELECT label, COUNT(*) FILTER (WHERE n = 1) AS eligible_1, SUM(retained) FILTER (WHERE n = 1) AS retained_1,
         COUNT(*) FILTER (WHERE n = 7) AS eligible_7, SUM(retained) FILTER (WHERE n = 7) AS retained_7,
         COUNT(*) FILTER (WHERE n = 30) AS eligible_30, SUM(retained) FILTER (WHERE n = 30) AS retained_30
  FROM returns GROUP BY label
)
SELECT COALESCE(periods.label, 'daily') AS period, CASE WHEN periods.label IS NULL THEN b.label END AS date,
       COALESCE(new_players, 0) AS new_players,
       COALESCE(CASE WHEN periods.label IS NULL THEN players ELSE dau END, 0) AS dau,
       COALESCE(wau, 0) AS wau, COALESCE(mau, 0) AS mau,
       avg_seconds, median_seconds, sessions_per_player,
       COALESCE(opened, 0) AS opened, COALESCE(drew, 0) AS drew,
       COALESCE(captured, 0) AS captured, COALESCE(captured_two, 0) AS captured_two,
       COALESCE(eligible_1, 0) AS eligible_1, COALESCE(retained_1, 0) AS retained_1,
       COALESCE(eligible_7, 0) AS eligible_7, COALESCE(retained_7, 0) AS retained_7,
       COALESCE(eligible_30, 0) AS eligible_30, COALESCE(retained_30, 0) AS retained_30
FROM (SELECT DISTINCT label FROM buckets) b LEFT JOIN periods USING (label)
LEFT JOIN funnel USING (label) LEFT JOIN engagement USING (label)
LEFT JOIN audience USING (label) LEFT JOIN retention USING (label)
ORDER BY period = 'daily', period, date
