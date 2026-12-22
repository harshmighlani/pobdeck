-- Set on an entry made by saving while someone types. Later saves of the same thing, by the same
-- person and soon after, take its place, so that a sitting is one entry in the history.
ALTER TABLE activity ADD COLUMN started_at TEXT;
