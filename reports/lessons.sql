WITH visits AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY platform, player_id ORDER BY opened_at, session_id) AS visit
  FROM player_openings
),
first_sessions AS (
  SELECT * FROM visits WHERE visit = 1 AND imported = 0 AND returning_player = 0
),
milestones AS (
  SELECT platform, session_id, opened_at, properties ->> '$.lesson' AS lesson,
         MAX(event_type = 'lesson_started') AS started, MAX(event_type = 'lesson_skipped') AS skipped,
         MIN(occurred_at) FILTER (WHERE event_type = 'lesson_completed') AS completed_at
  FROM player_events JOIN first_sessions USING (platform, player_id, session_id)
  WHERE event_type IN ('lesson_started', 'lesson_skipped', 'lesson_completed')
  GROUP BY platform, session_id, opened_at, lesson
),
steps AS (
  SELECT *, LAG(completed_at, 1, opened_at) OVER w AS previous_at, LEAD(completed_at) OVER w AS next_at
  FROM milestones WINDOW w AS (PARTITION BY platform, session_id ORDER BY completed_at NULLS LAST, lesson)
),
all_steps AS (
  SELECT platform, lesson, started, skipped, completed_at IS NOT NULL AS reached,
         completed_at - opened_at AS elapsed_ms, completed_at - previous_at AS step_ms,
         completed_at IS NOT NULL AND next_at IS NULL AS last_observed
  FROM steps
  UNION ALL
  SELECT platform, 'no_completed_lesson', 0, 0, 1, NULL, NULL, 1
  FROM first_sessions WHERE NOT EXISTS (
    SELECT 1 FROM milestones m WHERE m.platform = first_sessions.platform
      AND m.session_id = first_sessions.session_id AND m.completed_at IS NOT NULL
  )
)
SELECT platform, lesson, SUM(started) AS started, SUM(skipped) AS skipped,
       SUM(reached) AS reached, SUM(last_observed) AS last_observed,
       ROUND(AVG(elapsed_ms) / 1000, 1) AS avg_seconds_since_open,
       ROUND(AVG(step_ms) / 1000, 1) AS avg_seconds_since_previous
FROM all_steps GROUP BY platform, lesson ORDER BY platform, avg_seconds_since_open;
