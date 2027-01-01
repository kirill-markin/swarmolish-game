ALTER TABLE events ADD COLUMN is_debug INTEGER NOT NULL DEFAULT 0 CHECK (is_debug IN (0, 1));

CREATE INDEX test_session_markers ON events(platform, player_id, session_id)
WHERE is_test = 1 OR source = 'kirill_test' OR is_debug = 1 OR event_type GLOB 'debug_*';

CREATE VIEW test_markers AS
SELECT platform, player_id, session_id, is_test, source = 'kirill_test' AS is_kirill_test,
       is_debug = 1 OR event_type GLOB 'debug_*' AS is_debug
FROM events
WHERE is_test = 1 OR source = 'kirill_test' OR is_debug = 1 OR event_type GLOB 'debug_*';

CREATE VIEW test_sessions AS
SELECT platform, player_id, session_id, MAX(is_test) AS is_test,
       MAX(is_kirill_test) AS is_kirill_test, MAX(is_debug) AS is_debug
FROM test_markers
GROUP BY platform, player_id, session_id;

-- A late marker must also exclude events received before the panel opened.
DROP VIEW player_events;
CREATE VIEW player_events AS
SELECT * FROM events AS e WHERE NOT EXISTS (
  SELECT 1 FROM test_markers AS m
  WHERE m.platform = e.platform AND m.player_id = e.player_id AND m.session_id = e.session_id
);
