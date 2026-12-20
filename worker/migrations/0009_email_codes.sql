-- One-time email codes replace emailed sign-in links (magic_link_tokens is no longer used).
-- One row per email, so a new request replaces the earlier code. Only hashes are stored:
-- the email's SHA-256 as the key and the code's, bound to the email. A sign-up keeps the
-- chosen password's PBKDF2 hash here until the code is entered.
CREATE TABLE email_codes (
  email_hash TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  purpose TEXT NOT NULL,
  password_hash TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX idx_email_codes_expires_at ON email_codes (expires_at);
