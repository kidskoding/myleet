-- Messages from the in-app feedback dialog. `email` is set only when a signed-in learner
-- agreed to a reply; guests leave `user_id` empty.
CREATE TABLE feedback (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  email TEXT,
  page TEXT NOT NULL,
  message TEXT NOT NULL,
  user_agent TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX idx_feedback_created_at ON feedback (created_at);
