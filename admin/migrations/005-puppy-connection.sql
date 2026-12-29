-- Automated listing on Puppy Connection (2026-12-29, worker/pc.js). Safe to run twice: it only adds two
-- empty tables. The same statements are in schema.sql.

-- One row per puppy sent to Puppy Connection from here. NO BUYER DATA.
CREATE TABLE IF NOT EXISTS pc_listings (
  source_id      TEXT PRIMARY KEY,           -- the puppy's page address when first listed; a rename is followed through doc.former
  pc_id          TEXT,                       -- its id there, once it has arrived
  state          TEXT NOT NULL CHECK (state IN ('queued','sending','listed','failed')),
  pc_state_json  TEXT,                       -- where it stood there when last sent
  sent_json      TEXT,                       -- the price, deposit, status and photos last carried over
  error          TEXT,
  queued_at      TEXT NOT NULL,
  queued_by      TEXT NOT NULL,
  sent_at        TEXT,
  checked_at     TEXT
);

-- The listing timer's place. One row, id 1.
CREATE TABLE IF NOT EXISTS pc_sync (
  id             INTEGER PRIMARY KEY CHECK (id = 1),
  seen_audit_id  INTEGER NOT NULL DEFAULT 0,
  busy           INTEGER NOT NULL DEFAULT 0
);
