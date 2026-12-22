CREATE TABLE dashboards (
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

CREATE TABLE themes (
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

-- Widgets saved before this have no dashboard, and are read as belonging to `home`.
INSERT INTO dashboards (id, data, version, created_at, created_by, updated_at, updated_by)
SELECT 'home', '{"name":"Home"}', 1, now, actor, now, actor
FROM (
  SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS now,
    '{"subject":"pobdeck","name":"POBdeck","via":"ui","client":null}' AS actor
);
