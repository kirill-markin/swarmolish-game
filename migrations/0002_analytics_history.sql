DROP TRIGGER count_event;
ALTER TABLE analytics_control DROP COLUMN event_limit;

CREATE TRIGGER count_event AFTER INSERT ON events BEGIN
  SELECT RAISE(ABORT, 'analytics_disabled') WHERE NOT EXISTS (SELECT 1 FROM analytics_control WHERE enabled = 1);
  UPDATE analytics_control SET
    today = CASE WHEN day < NEW.received_at / 86400000 THEN 1 ELSE today + 1 END,
    day = max(day, NEW.received_at / 86400000),
    retained = retained + 1;
  SELECT RAISE(ABORT, 'analytics_quota') WHERE EXISTS (
    SELECT 1 FROM analytics_control WHERE today > daily_limit
  );
END;

-- Keep the daily cleanup proportional to legacy traffic as the history grows.
CREATE INDEX legacy_events_received ON events(received_at) WHERE schema_version = 1;
