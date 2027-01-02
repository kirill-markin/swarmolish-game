ALTER TABLE feedback ADD COLUMN status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed'));

CREATE INDEX feedback_inbox ON feedback(status, created_at, id);
