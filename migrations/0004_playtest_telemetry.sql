ALTER TABLE events ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0 CHECK (is_test IN (0, 1));
ALTER TABLE events ADD COLUMN event_seq INTEGER CHECK (event_seq > 0);

CREATE VIEW player_events AS
SELECT * FROM events WHERE is_test = 0 AND source <> 'kirill_test';

CREATE VIEW player_openings AS
SELECT platform, player_id, session_id, MIN(occurred_at) AS opened_at,
       MAX(json_extract(properties, '$.returning')) AS returning_player,
       MAX(json_extract(properties, '$.imported')) AS imported
FROM player_events WHERE event_type = 'game_opened'
GROUP BY platform, player_id, session_id;
