-- Payment links, failure emails and the nightly backup (2026-12-27). Safe to run twice: it only
-- adds three empty tables. The same statements are in schema.sql.

-- A link the owners made for one family. The amount is fixed here when it is made, so nothing in the
-- address can change it. NO BUYER DATA: the puppy, the amount and what it is for, never who.
CREATE TABLE IF NOT EXISTS pay_links (
  id            TEXT PRIMARY KEY,           -- the end of the address, /pay/<id>
  puppy         TEXT NOT NULL,              -- records.key; a rename is followed through doc.former
  kind          TEXT NOT NULL CHECK (kind IN ('deposit','full','balance','other')),
  lines_json    TEXT NOT NULL,              -- [[words, cents], ...] as the family sees them
  total         INTEGER NOT NULL,           -- cents
  held          TEXT NOT NULL,              -- the puppy's status when the link was made
  created_at    TEXT NOT NULL,
  created_by    TEXT NOT NULL,
  expires_at    TEXT NOT NULL,
  cancelled_at  TEXT,
  paid_at       TEXT,
  paid_session  TEXT
);
CREATE INDEX IF NOT EXISTS pay_links_puppy ON pay_links (puppy, created_at);

-- One row per problem emailed to Alex, so a fault that repeats every minute is one email
-- (worker/alerts.js). A 'strike:' row counts a fault that has not lasted long enough to send.
CREATE TABLE IF NOT EXISTS alerts (
  key      TEXT PRIMARY KEY,
  subject  TEXT NOT NULL,
  sent_at  TEXT NOT NULL
);

-- When a nightly job last finished (worker/backup.js).
CREATE TABLE IF NOT EXISTS jobs (
  name     TEXT PRIMARY KEY,
  last_at  TEXT NOT NULL,
  detail   TEXT
);
