CREATE TABLE analytics_control (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  daily_limit INTEGER NOT NULL CHECK (daily_limit >= 0),
  event_limit INTEGER NOT NULL CHECK (event_limit >= 0),
  day INTEGER NOT NULL DEFAULT 0,
  today INTEGER NOT NULL DEFAULT 0,
  retained INTEGER NOT NULL DEFAULT 0
) STRICT;

INSERT INTO analytics_control (id, enabled, daily_limit, event_limit) VALUES (1, 1, 10000, 120000);

CREATE TABLE events (
  event_id TEXT PRIMARY KEY,
  schema_version INTEGER NOT NULL,
  occurred_at INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  game_version TEXT NOT NULL,
  device TEXT NOT NULL,
  source TEXT NOT NULL,
  event_type TEXT NOT NULL,
  properties TEXT NOT NULL CHECK (json_valid(properties))
) STRICT;

CREATE INDEX events_received ON events(received_at);

-- AFTER runs only for new IDs. Abort the whole statement if one new event exceeds the budget.
CREATE TRIGGER count_event AFTER INSERT ON events BEGIN
  SELECT RAISE(ABORT, 'analytics_disabled') WHERE NOT EXISTS (SELECT 1 FROM analytics_control WHERE enabled = 1);
  UPDATE analytics_control SET
    today = CASE WHEN day < NEW.received_at / 86400000 THEN 1 ELSE today + 1 END,
    day = max(day, NEW.received_at / 86400000),
    retained = retained + 1;
  SELECT RAISE(ABORT, 'analytics_quota') WHERE EXISTS (
    SELECT 1 FROM analytics_control WHERE today > daily_limit OR retained > event_limit
  );
END;

CREATE TRIGGER expire_event AFTER DELETE ON events BEGIN
  UPDATE analytics_control SET retained = retained - 1;
END;

CREATE VIEW openings AS
SELECT platform, player_id, session_id, MIN(occurred_at) AS opened_at,
       MAX(json_extract(properties, '$.returning')) AS returning_player,
       MAX(json_extract(properties, '$.imported')) AS imported
FROM events WHERE event_type = 'game_opened'
GROUP BY platform, player_id, session_id;
