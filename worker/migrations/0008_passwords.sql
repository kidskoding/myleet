-- Optional passwords. NULL means the account has none and signs in by GitHub, Google or
-- an emailed link. The value is `pbkdf2-sha256$<iterations>$<salt b64>$<hash b64>`
-- (src/password.rs), never the password itself.

ALTER TABLE users ADD COLUMN password_hash TEXT;
