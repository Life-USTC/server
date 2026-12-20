-- Day numbers use midnight in Shanghai (UTC+08:00). Keep just one bit of
-- information per account and day, even for a delayed or repeated delivery.
CREATE TABLE account_activity_day (
  day INTEGER NOT NULL,
  account_key TEXT NOT NULL REFERENCES account_activity(account_key) ON DELETE CASCADE,
  PRIMARY KEY (day, account_key)
) STRICT, WITHOUT ROWID;
CREATE INDEX account_activity_day_account ON account_activity_day (account_key);

CREATE TRIGGER forget_activity_days AFTER UPDATE OF deleted_at ON account_activity
WHEN NEW.deleted_at IS NOT NULL
BEGIN
  DELETE FROM account_activity_day WHERE account_key = NEW.account_key;
END;

-- Start the coverage clock when the new Worker first runs, not when an
-- operator prepares the schema. A partial rollout day is not a return day.
CREATE TABLE usage_collection (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  started_at INTEGER NOT NULL CHECK (started_at > 0)
) STRICT;

CREATE TABLE favorite_snapshot (
  kind TEXT PRIMARY KEY CHECK (kind IN ('section', 'event', 'organizer', 'all')),
  items INTEGER NOT NULL CHECK (items >= 0),
  owners INTEGER NOT NULL CHECK (owners BETWEEN 0 AND items),
  updated_at INTEGER NOT NULL CHECK (updated_at > 0)
) STRICT;

-- Queue delivery IDs only deduplicate retries. No account or target IDs.
CREATE TABLE favorite_change (
  message_id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('section', 'event', 'organizer')),
  action TEXT NOT NULL CHECK (action IN ('add', 'remove')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  occurred_at INTEGER NOT NULL CHECK (occurred_at > 0)
) STRICT;
CREATE INDEX favorite_change_occurred_at ON favorite_change (occurred_at);
