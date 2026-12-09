CREATE TABLE account_activity (
  account_key TEXT PRIMARY KEY NOT NULL
    CHECK (length(account_key) = 64 AND account_key NOT GLOB '*[^0-9a-f]*'),
  last_seen_at INTEGER CHECK (last_seen_at > 0),
  deleted_at INTEGER CHECK (deleted_at > 0),
  CHECK ((last_seen_at IS NULL) <> (deleted_at IS NULL))
) STRICT;

CREATE INDEX account_activity_last_seen_at ON account_activity (last_seen_at)
  WHERE deleted_at IS NULL;
CREATE INDEX account_activity_deleted_at ON account_activity (deleted_at)
  WHERE deleted_at IS NOT NULL;

CREATE TABLE account_lifecycle (
  account_key TEXT NOT NULL
    CHECK (length(account_key) = 64 AND account_key NOT GLOB '*[^0-9a-f]*'),
  kind TEXT NOT NULL CHECK (kind IN ('account.created', 'account.deleted')),
  occurred_at INTEGER NOT NULL CHECK (occurred_at > 0),
  PRIMARY KEY (account_key, kind)
) STRICT;

CREATE INDEX account_lifecycle_occurred_at ON account_lifecycle (occurred_at);
