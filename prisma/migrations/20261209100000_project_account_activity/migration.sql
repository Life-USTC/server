BEGIN;

CREATE TABLE public."AccountActivity" (
  "userId" text NOT NULL,
  "lastSeenAt" timestamp(3) NOT NULL,
  CONSTRAINT "AccountActivity_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "AccountActivity_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES public."User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

ALTER TABLE public."AccountActivity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."AccountActivity" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."AccountActivity" FROM PUBLIC;

CREATE FUNCTION public.project_account_activity()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET row_security = on
AS $fn$
BEGIN
  INSERT INTO public."AccountActivity" AS activity ("userId", "lastSeenAt")
  SELECT "userId", pg_catalog.max("occurredAt")
  FROM new_events
  WHERE "userId" IS NOT NULL
  GROUP BY "userId"
  ORDER BY "userId"
  ON CONFLICT ("userId") DO UPDATE
    SET "lastSeenAt" = EXCLUDED."lastSeenAt"
    WHERE activity."lastSeenAt" < EXCLUDED."lastSeenAt";
  RETURN NULL;
END
$fn$;

REVOKE EXECUTE ON FUNCTION public.project_account_activity() FROM PUBLIC;

CREATE TRIGGER project_account_activity
AFTER INSERT ON public."FeatureOperationEvent"
REFERENCING NEW TABLE AS new_events
FOR EACH STATEMENT EXECUTE FUNCTION public.project_account_activity();

DO $roles$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'life_ustc_function_owner') THEN
    GRANT SELECT, INSERT, UPDATE ("lastSeenAt"), DELETE
      ON TABLE public."AccountActivity" TO life_ustc_function_owner;
    CREATE POLICY "AccountActivity_function_owner" ON public."AccountActivity"
      FOR ALL TO life_ustc_function_owner USING (true) WITH CHECK (true);
    ALTER FUNCTION public.project_account_activity() OWNER TO life_ustc_function_owner;
  END IF;
END
$roles$;

COMMIT;
