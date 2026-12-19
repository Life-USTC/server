BEGIN;

-- Reads, new reservations and final settlement use the same usage calculation.
-- Replacing a reservation counts the inspected object instead of its old size.
CREATE FUNCTION public.read_own_upload_usage(p_now timestamp, p_replacing_key text)
RETURNS TABLE (file_count bigint, used_bytes bigint)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT count(*), coalesce(sum(file.size), 0) + (
    SELECT coalesce(sum(pending.size), 0)
    FROM public."UploadPending" AS pending
    WHERE pending."userId" = NULLIF(current_setting('app.user_id', true), '')
      AND pending."expiresAt" > p_now AND pending.key IS DISTINCT FROM p_replacing_key
  )
  FROM public."Upload" AS file
  WHERE file."userId" = NULLIF(current_setting('app.user_id', true), '');
$function$;

-- This bounded cleanup removes metadata only. Leased rows and storage objects
-- remain under the existing PUT, completion and storage cleanup protocols.
CREATE FUNCTION public.prune_own_upload_reservations(p_now timestamp, p_exclude_key text)
RETURNS void
LANGUAGE sql VOLATILE SECURITY INVOKER
SET search_path = ''
AS $function$
  WITH expired AS (
    SELECT id FROM public."UploadPending"
    WHERE "userId" = NULLIF(current_setting('app.user_id', true), '')
      AND "expiresAt" < p_now AND key IS DISTINCT FROM p_exclude_key
      AND phase IN ('reserved', 'uploaded')
      AND ("leaseExpiresAt" IS NULL OR "leaseExpiresAt" < p_now)
    ORDER BY "expiresAt", key LIMIT 25 FOR UPDATE
  )
  DELETE FROM public."UploadPending" AS pending
  USING expired WHERE pending.id = expired.id;
$function$;

CREATE FUNCTION public.reserve_upload(
  p_key text, p_filename text, p_content_type text, p_size integer, p_quota bigint
)
RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  actor text := NULLIF(current_setting('app.user_id', true), '');
  now_utc timestamp := date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC');
  used bigint;
BEGIN
  -- Reservation and settlement share the Worker's serializable retry boundary.
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'Upload reservation requires a serializable transaction' USING ERRCODE = '25000';
  END IF;
  IF actor IS NULL OR p_key IS NULL OR NOT starts_with(p_key, 'uploads/' || actor || '/') THEN
    RAISE EXCEPTION 'Upload owner required' USING ERRCODE = '42501';
  END IF;
  IF p_size IS NULL OR p_size <= 0 OR p_quota IS NULL OR p_quota < 0 THEN
    RAISE EXCEPTION 'Invalid upload size or quota' USING ERRCODE = '22023';
  END IF;

  PERFORM public.prune_own_upload_reservations(now_utc, NULL);
  SELECT used_bytes INTO used FROM public.read_own_upload_usage(now_utc, NULL);
  IF used + p_size > p_quota THEN
    -- A normal refusal still commits bounded metadata cleanup.
    RETURN NULL;
  END IF;
  INSERT INTO public."UploadPending" (
    id, "userId", key, filename, "contentType", size, "attemptId", "expiresAt", "createdAt", "updatedAt"
  ) VALUES (
    gen_random_uuid()::text, actor, p_key, p_filename, p_content_type, p_size,
    gen_random_uuid()::text, now_utc + interval '5 minutes', now_utc, now_utc
  );
  RETURN used;
END
$function$;

REVOKE ALL ON FUNCTION
  public.read_own_upload_usage(timestamp, text),
  public.prune_own_upload_reservations(timestamp, text),
  public.reserve_upload(text, text, text, integer, bigint)
FROM PUBLIC;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT EXECUTE ON FUNCTION
      public.read_own_upload_usage(timestamp, text),
      public.prune_own_upload_reservations(timestamp, text),
      public.reserve_upload(text, text, text, integer, bigint)
    TO life_ustc_runtime;
  END IF;
END
$grants$;

COMMIT;
