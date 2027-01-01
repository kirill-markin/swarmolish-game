CREATE TABLE feedback (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('bug', 'idea', 'other')),
  message TEXT NOT NULL,
  email TEXT NOT NULL,
  screenshot TEXT NOT NULL,
  build TEXT NOT NULL,
  device TEXT NOT NULL CHECK (device IN ('desktop', 'tablet', 'mobile')),
  notified_at INTEGER
) STRICT;

CREATE INDEX feedback_created ON feedback(created_at);
CREATE INDEX feedback_pending ON feedback(created_at) WHERE notified_at IS NULL;
