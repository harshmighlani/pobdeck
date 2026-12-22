-- Gives notes their own table and keeps the state before and after every change, so that any
-- change can be undone. Each kind of record gets a table with these same columns.
CREATE TABLE notes (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  data TEXT NOT NULL CHECK (json_valid(data)),
  version INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL CHECK (json_valid(created_by)),
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL CHECK (json_valid(updated_by)),
  deleted_at TEXT
);

CREATE INDEX notes_live ON notes (seq) WHERE deleted_at IS NULL;
CREATE INDEX notes_trash ON notes (deleted_at) WHERE deleted_at IS NOT NULL;

CREATE TABLE activity (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  command TEXT NOT NULL,
  summary TEXT NOT NULL,
  actor TEXT NOT NULL CHECK (json_valid(actor)),
  created_at TEXT NOT NULL,
  undoes TEXT REFERENCES activity (id)
);

-- One row per record changed. `version` is the version the change produced, so the primary key
-- also stops two writes from both building on the same version.
CREATE TABLE changes (
  record_type TEXT NOT NULL,
  record_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  activity_id TEXT NOT NULL REFERENCES activity (id),
  before TEXT CHECK (before IS NULL OR json_valid(before)),
  after TEXT NOT NULL CHECK (json_valid(after)),
  PRIMARY KEY (record_type, record_id, version)
);

CREATE INDEX changes_activity ON changes (activity_id);

INSERT INTO notes (id, data, version, created_at, created_by, updated_at, updated_by)
SELECT id, data, version, created_at, actor, updated_at, actor
FROM records WHERE kind = 'note' ORDER BY seq;

INSERT INTO activity (id, command, summary, actor, created_at)
SELECT id, json_extract(data, '$.command'), json_extract(data, '$.summary'), actor, created_at
FROM records WHERE kind = 'activity' ORDER BY seq;

INSERT INTO changes (record_type, record_id, version, activity_id, before, after)
SELECT 'note', note.id, note.version, log.id, NULL,
  json_object('data', json(note.data), 'deletedAt', NULL)
FROM records AS log
JOIN records AS note ON note.kind = 'note' AND note.id = json_extract(log.data, '$.targetId')
WHERE log.kind = 'activity';

-- `records` stays for now: the previous version of the Worker reads it until this one is live.
