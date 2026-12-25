-- 2026-12-25. Tables for editor version 2 (docs/editor-v2-build.md, steps 3 to 6). Only new,
-- empty tables: no row an owner saved is read or changed, and a second run does nothing.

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
