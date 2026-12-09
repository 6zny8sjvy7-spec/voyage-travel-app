-- Candidate additive migration only; separate from existing revision table.
CREATE TABLE IF NOT EXISTS voyage_wishlist_photo_backup (
 trip_id TEXT NOT NULL, photo_id TEXT NOT NULL, envelope TEXT NOT NULL, digest TEXT NOT NULL,
 received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(trip_id,photo_id)
);
