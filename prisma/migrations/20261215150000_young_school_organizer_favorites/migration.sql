BEGIN;

CREATE TABLE "UserYoungSchoolOrganizerFavorite" (
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "organizerId" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("userId", "sourceId")
);
CREATE UNIQUE INDEX "UserYoungSchoolOrganizerFavorite_userId_organizerId_key"
  ON "UserYoungSchoolOrganizerFavorite" ("userId", "organizerId");

ALTER TABLE "YoungNotification"
  ADD COLUMN "schoolOrganizerSourceIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "UserYoungSchoolOrganizerFavorite" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UserYoungSchoolOrganizerFavorite" FORCE ROW LEVEL SECURITY;
CREATE POLICY "UserYoungSchoolOrganizerFavorite_owner_isolation"
  ON "UserYoungSchoolOrganizerFavorite" FOR ALL
  USING ("userId" = NULLIF(current_setting('app.user_id', true), ''))
  WITH CHECK ("userId" = NULLIF(current_setting('app.user_id', true), ''));
REVOKE ALL ON TABLE "UserYoungSchoolOrganizerFavorite" FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.list_young_notification_recipients(after_id text, batch_size integer)
RETURNS TABLE (id text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT recipients."userId" FROM (
    SELECT "userId" FROM public."UserYoungEventSubscription"
    UNION SELECT "userId" FROM public."UserYoungOrganizerSubscription"
    UNION SELECT "userId" FROM public."UserYoungSchoolOrganizerFavorite"
  ) recipients WHERE after_id IS NULL OR recipients."userId" > after_id
  ORDER BY recipients."userId" LIMIT LEAST(GREATEST(batch_size, 1), 100);
$$;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "UserYoungSchoolOrganizerFavorite" TO life_ustc_runtime;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_function_owner') THEN
    GRANT SELECT ("userId") ON "UserYoungSchoolOrganizerFavorite" TO life_ustc_function_owner;
    CREATE POLICY "UserYoungSchoolOrganizerFavorite_recipients"
      ON "UserYoungSchoolOrganizerFavorite" FOR SELECT TO life_ustc_function_owner USING (true);
  END IF;
END
$grants$;

COMMIT;
