CREATE TABLE tasks (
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

CREATE TABLE task_columns (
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

CREATE TABLE task_categories (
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

CREATE INDEX tasks_live ON tasks (data ->> 'column', seq) WHERE deleted_at IS NULL;

-- `done` always exists. A task is complete when it is in that column.
INSERT INTO task_columns (id, data, version, created_at, created_by, updated_at, updated_by)
SELECT id, json_object('name', name, 'order', position), 1, now, actor, now, actor
FROM (
  SELECT 'todo' AS id, 'To do' AS name, 0 AS position
  UNION ALL SELECT 'doing', 'Doing', 1
  UNION ALL SELECT 'done', 'Done', 2
), (
  SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS now,
    '{"subject":"pobdeck","name":"POBdeck","via":"ui","client":null}' AS actor
);
