BEGIN;

CREATE TABLE public."AccountActivityDeletionOutbox" (
  "accountKey" text PRIMARY KEY CHECK ("accountKey" ~ '^[0-9a-f]{64}$'),
  "occurredAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "AccountActivityDeletionOutbox_occurredAt_accountKey_idx"
  ON public."AccountActivityDeletionOutbox" ("occurredAt", "accountKey");

ALTER TABLE public."AccountActivityDeletionOutbox" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."AccountActivityDeletionOutbox" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public."AccountActivityDeletionOutbox" FROM PUBLIC;

DO $roles$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'life_ustc_auth_runtime') THEN
    GRANT INSERT ON public."AccountActivityDeletionOutbox" TO life_ustc_auth_runtime;
    CREATE POLICY "AccountActivityDeletionOutbox_auth_insert"
      ON public."AccountActivityDeletionOutbox" FOR INSERT
      TO life_ustc_auth_runtime WITH CHECK (true);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'life_ustc_maintenance_runtime') THEN
    GRANT SELECT, DELETE ON public."AccountActivityDeletionOutbox" TO life_ustc_maintenance_runtime;
    CREATE POLICY "AccountActivityDeletionOutbox_maintenance_select"
      ON public."AccountActivityDeletionOutbox" FOR SELECT
      TO life_ustc_maintenance_runtime USING (true);
    CREATE POLICY "AccountActivityDeletionOutbox_maintenance_delete"
      ON public."AccountActivityDeletionOutbox" FOR DELETE
      TO life_ustc_maintenance_runtime USING (true);
  END IF;
END;
$roles$;

COMMIT;
