ALTER TABLE events ADD COLUMN collection_mode TEXT NOT NULL DEFAULT 'unknown'
  CHECK (collection_mode IN ('unknown', 'explicit', 'automatic'));
