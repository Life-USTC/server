CREATE TABLE public."YoungEventObservation" (
  "eventId" integer NOT NULL,
  "source" text NOT NULL,
  "sourceEndpoint" text NOT NULL,
  "observedAt" timestamptz(3) NOT NULL,
  "payload" jsonb NOT NULL,
  CONSTRAINT "YoungEventObservation_pkey" PRIMARY KEY ("eventId", "source"),
  CONSTRAINT "YoungEventObservation_eventId_fkey"
    FOREIGN KEY ("eventId") REFERENCES public."YoungEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "YoungEventObservation_source_check"
    CHECK ("source" IN ('active', 'ended', 'series', 'title-search')),
  CONSTRAINT "YoungEventObservation_sourceEndpoint_check"
    CHECK ("sourceEndpoint" ~ '^https://young[.]ustc[.]edu[.]cn/[^?#[:space:]]+$'),
  CONSTRAINT "YoungEventObservation_payload_check" CHECK (pg_catalog.jsonb_typeof("payload") = 'object')
);

CREATE INDEX "YoungEventObservation_observedAt_eventId_source_idx"
  ON public."YoungEventObservation" ("observedAt", "eventId", "source");

ALTER TABLE public."YoungEventObservation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."YoungEventObservation" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."YoungEventObservation" FROM PUBLIC;

CREATE FUNCTION public.purge_expired_young_event_observations()
RETURNS bigint
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $function$
  WITH expired AS (
    SELECT observation."eventId", observation."source"
    FROM public."YoungEventObservation" AS observation
    WHERE observation."observedAt" < pg_catalog.statement_timestamp() - interval '720 hours'
    ORDER BY observation."observedAt", observation."eventId", observation."source"
    LIMIT 1000
    FOR UPDATE OF observation SKIP LOCKED
  ), deleted AS (
    DELETE FROM public."YoungEventObservation" AS observation
    USING expired
    WHERE observation."eventId" = expired."eventId"
      AND observation."source" = expired."source"
    RETURNING 1
  )
  SELECT pg_catalog.count(*) FROM deleted
$function$;

REVOKE EXECUTE ON FUNCTION public.purge_expired_young_event_observations() FROM PUBLIC;

DO $roles$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_importer') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ("sourceEndpoint", "observedAt", "payload") ON TABLE public."YoungEventObservation" TO life_ustc_importer';
    EXECUTE 'CREATE POLICY "YoungEventObservation_importer" ON public."YoungEventObservation" FOR ALL TO life_ustc_importer USING (true) WITH CHECK (true)';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_function_owner') THEN
    EXECUTE 'GRANT SELECT ("eventId", "source", "observedAt"), UPDATE ("eventId"), DELETE ON TABLE public."YoungEventObservation" TO life_ustc_function_owner';
    EXECUTE 'CREATE POLICY "YoungEventObservation_function_owner" ON public."YoungEventObservation" FOR ALL TO life_ustc_function_owner USING (true) WITH CHECK (true)';
    EXECUTE 'ALTER FUNCTION public.purge_expired_young_event_observations() OWNER TO life_ustc_function_owner';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_maintenance_runtime') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.purge_expired_young_event_observations() TO life_ustc_maintenance_runtime';
  END IF;
END
$roles$;
