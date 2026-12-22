CREATE TABLE calendar_events (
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

CREATE TABLE calendar_feeds (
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

-- What each feed was last read from and held. It is apart from the feed's record because the address
-- is a secret, which must not reach history or agents, and because the events are only a copy.
CREATE TABLE calendar_sources (
  record_id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  -- What the site sent to say which copy this is.
  etag TEXT,
  modified TEXT,
  events TEXT NOT NULL CHECK (json_valid(events)),
  -- When the events were last read in full, last looked at, and last different.
  read_at TEXT NOT NULL,
  checked_at TEXT NOT NULL,
  changed_at TEXT NOT NULL,
  error TEXT
);

CREATE INDEX calendar_events_live ON calendar_events (data ->> 'date') WHERE deleted_at IS NULL;
