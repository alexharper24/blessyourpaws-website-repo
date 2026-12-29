-- The Bless Your Paws owner editor's database (D1, its own, in the Bless Your Paws account).
--
-- IF NOT EXISTS throughout, so running this against an existing database does nothing.
--
-- Each content row keeps the WHOLE record as it appears in data/*.json, in `doc`. That is
-- deliberate, and it is the main way this editor differs from Teapup's. The export has to
-- reproduce the files byte for byte, including key order, and a record kept as its own JSON
-- keeps its key order through every save without a shape table to maintain. The few columns
-- beside it exist only for ordering, conflict checks and lookups.
--
-- NO BUYER DATA. A puppy is available, reserved or adopted. Who reserved or adopted her is
-- not stored here, and there is no table for it.
--
-- NO DELETES. Nothing in the editor removes a photo, or a puppy, litter, parent or review the
-- site has shown. A review can be hidden and a litter can be moved to past litters. The two
-- exceptions never reached a page: a record created since the last publish, which Undo can take
-- away, and a puppy added by mistake that never had a photo.

CREATE TABLE IF NOT EXISTS people (
  email        TEXT PRIMARY KEY COLLATE NOCASE,
  display_name TEXT NOT NULL,
  is_admin     INTEGER NOT NULL DEFAULT 0,
  added_at     TEXT NOT NULL,
  added_by     TEXT NOT NULL
);

-- One table per data file. `key` is the record's slug, or for reviews a generated id.
CREATE TABLE IF NOT EXISTS records (
  file        TEXT NOT NULL CHECK (file IN ('puppies','litters','adults','reviews','breeds')),
  key         TEXT NOT NULL,
  doc         TEXT NOT NULL,
  sort_order  INTEGER NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,
  updated_at  TEXT NOT NULL,
  updated_by  TEXT NOT NULL,
  PRIMARY KEY (file, key)
);

-- A photograph uploaded in the editor, kept in R2 (bucket blessyourpaws-photos) under `key`
-- until a publish commits it to the repo. This row is its record. (The first build held the
-- bytes in a `data` column here; Alex approved R2 the same day, 2026-10-16, before any photo
-- was uploaded, and the column was dropped.)
CREATE TABLE IF NOT EXISTS uploads (
  key         TEXT PRIMARY KEY,           -- R2 key, pending/<folder>/<stem>.jpg
  repo_path   TEXT NOT NULL UNIQUE,       -- uploads/<folder>/<stem>.<ext>
  stem        TEXT NOT NULL UNIQUE,       -- what data/*.json names, e.g. eden-22
  owner_file  TEXT NOT NULL,
  owner_key   TEXT NOT NULL,
  bytes       INTEGER NOT NULL,
  committed   INTEGER NOT NULL DEFAULT 0,
  -- Set when a publish round has sent the photo to GitHub as a blob, so the next round and the
  -- final commit reuse it (2026-10-18, publishing in rounds; see worker/publish.js).
  blob_sha    TEXT,
  staged_at   TEXT,
  created_at  TEXT NOT NULL,
  created_by  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  file        TEXT,
  key         TEXT,
  action      TEXT NOT NULL,
  detail      TEXT,
  actor       TEXT NOT NULL,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS publishes (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  actor        TEXT NOT NULL,
  summary_json TEXT,
  commit_sha   TEXT,
  started_at   TEXT NOT NULL,
  finished_at  TEXT,
  outcome      TEXT
);

-- Editor version 2 (migrations/003-editor-v2.sql).

-- One row per save that creates something, named by the form that sent it, written in the same
-- batch. A double tap or a retry finds the row and gets the first save's record back.
CREATE TABLE IF NOT EXISTS once (
  id          TEXT PRIMARY KEY,
  file        TEXT NOT NULL,
  key         TEXT NOT NULL,
  created_at  TEXT NOT NULL
);

-- What the Settings screen holds. No row means the default in worker/store.js.
CREATE TABLE IF NOT EXISTS settings (
  name        TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  updated_by  TEXT NOT NULL
);

-- A puppy's video, kept in R2 under video/ and never sent to GitHub.
CREATE TABLE IF NOT EXISTS videos (
  name        TEXT PRIMARY KEY,
  owner_key   TEXT NOT NULL,
  bytes       INTEGER NOT NULL,
  created_at  TEXT NOT NULL,
  created_by  TEXT NOT NULL
);

-- The publish timer's place (worker/autopublish.js). One row, id 1.
CREATE TABLE IF NOT EXISTS auto_publish (
  id                INTEGER PRIMARY KEY CHECK (id = 1),
  seen_audit_id     INTEGER NOT NULL DEFAULT 0,
  last_published_at TEXT,
  last_error        TEXT,
  last_error_at     TEXT
);

-- Whether a publish reached the site (worker/livecheck.js). One row per publish looked at.
CREATE TABLE IF NOT EXISTS live_checks (
  publish_id  INTEGER PRIMARY KEY,
  state       TEXT NOT NULL,
  checked_at  TEXT NOT NULL,
  retry_sha   TEXT
);

-- Payment links, failure emails and the nightly backup (migrations/004-payment-links.sql).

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

-- Automated listing on Puppy Connection (migrations/005-puppy-connection.sql).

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
