CREATE TABLE widgets (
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

CREATE INDEX widgets_trash ON widgets (deleted_at) WHERE deleted_at IS NOT NULL;

-- Notes used to fill the page. This keeps them on it.
INSERT INTO widgets (id, data, version, created_at, created_by, updated_at, updated_by)
SELECT 'starter-notes',
  '{"type":"notes","title":"Notes","settings":{"count":5},"position":{"x":0,"y":0,"w":6,"h":8}}',
  1, now, actor, now, actor
FROM (
  SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS now,
    '{"subject":"pobdeck","name":"POBdeck","via":"ui","client":null}' AS actor
);
