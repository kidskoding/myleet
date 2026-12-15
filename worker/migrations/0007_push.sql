-- Practice reminders by web push, so they arrive while myleet is closed. A device
-- uploads only the times of its next reminders; the words stay on the device, and the
-- service worker shows them when the (empty) push arrives.

CREATE TABLE push_subscriptions (
  -- SHA-256 of the endpoint.
  id TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL,
  -- JSON array of Unix ms, ascending: the reminders still to send.
  times_json TEXT NOT NULL DEFAULT '[]',
  -- The first of times_json; NULL when nothing is left to send.
  next_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX idx_push_subscriptions_next_at ON push_subscriptions (next_at);

-- The VAPID key pair push services check our sends against, made by the Worker the
-- first time it is needed. One row; the key never changes, or every device would have
-- to subscribe again.
CREATE TABLE push_keys (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  -- base64url of the P-256 private scalar and of the uncompressed public point.
  private_key TEXT NOT NULL,
  public_key TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
