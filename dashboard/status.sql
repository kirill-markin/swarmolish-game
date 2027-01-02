CREATE TABLE IF NOT EXISTS decisions (
  audience TEXT NOT NULL CHECK (audience IN ('players', 'qa')),
  issue TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  status TEXT NOT NULL CHECK (status IN ('open', 'resolved', 'ignored')),
  note TEXT NOT NULL CHECK (length(note) <= 500),
  changed INTEGER NOT NULL,
  build TEXT,
  PRIMARY KEY (audience, issue, revision)
) STRICT;
