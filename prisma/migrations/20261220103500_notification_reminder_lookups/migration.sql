-- Statement-level triggers match a deadline by owner and source, or a
-- subscription by its unique cursor. Keep expiry edits out of the index keys.
CREATE INDEX CONCURRENTLY "CampusNotification_deadline_source_idx"
  ON public."CampusNotification" ("userId", "sourceId")
  WHERE kind IN ('homework_due', 'todo_due');

CREATE INDEX CONCURRENTLY "CampusNotification_cursor_idx"
  ON public."CampusNotification" ("cursorId") WHERE "cursorId" IS NOT NULL;
