-- Where the owner's messages to their agent go, and the address they come from. Holds one row,
-- `agent`. It exists from the start, so undoing the first change has something to go back to.
CREATE TABLE agent_email (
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

INSERT INTO agent_email (id, data, version, created_at, created_by, updated_at, updated_by)
SELECT 'agent', '{"name":"","to":"","from":""}', 1, now, actor, now, actor
FROM (
  SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS now,
    '{"subject":"pobdeck","name":"POBdeck","via":"ui","client":null}' AS actor
);
