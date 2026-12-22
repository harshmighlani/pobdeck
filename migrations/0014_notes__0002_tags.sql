-- Tags for notes, and the order the owner has put notes in by hand.
CREATE TABLE note_tags (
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

-- Two agents can use the same new tag at once. Only one of them can create it.
CREATE UNIQUE INDEX note_tags_name
  ON note_tags (coalesce(data ->> 'parent', ''), lower(data ->> 'name'))
  WHERE deleted_at IS NULL;

-- One for each note that holds others in a chosen order, with that note's id, and one called top.
CREATE TABLE note_orders (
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
