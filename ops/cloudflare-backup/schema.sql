-- Staging only; no personal data or credentials.
CREATE TABLE IF NOT EXISTS voyage_backup (
 trip_id TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>=1),
 ciphertext TEXT NOT NULL, digest TEXT NOT NULL,
 received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(trip_id,version)
);
