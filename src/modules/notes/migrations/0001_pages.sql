-- Finds the pages inside a page. Notes from before there were pages have no parent.
CREATE INDEX notes_parent ON notes (data ->> 'parent') WHERE deleted_at IS NULL;
