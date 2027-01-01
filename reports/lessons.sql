WITH visits AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY platform, player_id ORDER BY opened_at, session_id) AS visit
  FROM openings
),
first_sessions AS (
  SELECT * FROM visits WHERE visit = 1 AND imported = 0 AND returning_player = 0
),
milestones AS (
  SELECT platform, session_id, opened_at, properties ->> '$.lesson' AS lesson, MIN(occurred_at) AS completed_at
  FROM events JOIN first_sessions USING (platform, player_id, session_id)
  WHERE event_type = 'lesson_completed'
  GROUP BY platform, session_id, opened_at, lesson
),
steps AS (
  SELECT *, LAG(completed_at, 1, opened_at) OVER w AS previous_at, LEAD(completed_at) OVER w AS next_at
  FROM milestones WINDOW w AS (PARTITION BY platform, session_id ORDER BY completed_at, lesson)
),
all_steps AS (
  SELECT platform, session_id, lesson, completed_at - opened_at AS elapsed_ms,
         completed_at - previous_at AS step_ms, next_at IS NULL AS last_observed
  FROM steps
  UNION ALL
  SELECT platform, session_id, 'no_completed_lesson', NULL, NULL, 1
  FROM first_sessions WHERE NOT EXISTS (
    SELECT 1 FROM milestones m WHERE m.platform = first_sessions.platform AND m.session_id = first_sessions.session_id
  )
)
SELECT platform, lesson, COUNT(*) AS reached, SUM(last_observed) AS last_observed,
       ROUND(AVG(elapsed_ms) / 1000, 1) AS avg_seconds_since_open,
       ROUND(AVG(step_ms) / 1000, 1) AS avg_seconds_since_previous
FROM all_steps GROUP BY platform, lesson ORDER BY platform, avg_seconds_since_open;
