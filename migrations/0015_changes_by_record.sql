-- The history of one item is looked up by its id alone, which the primary key cannot help with.
CREATE INDEX changes_record ON changes (record_id);
