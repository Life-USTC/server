BEGIN;

CREATE FUNCTION public.change_section_subscriptions(p_ids integer[], p_add boolean)
RETURNS TABLE (accepted_ids integer[], changed_ids integer[])
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  actor text := NULLIF(current_setting('app.user_id', true), '');
  section_id integer;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'User context required' USING ERRCODE = '42501';
  END IF;
  IF p_ids IS NULL OR p_add IS NULL THEN
    RAISE EXCEPTION 'Missing membership change' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public."User" WHERE id = actor FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  accepted_ids := ARRAY(
    SELECT id FROM unnest(p_ids) WITH ORDINALITY AS candidates(id, n)
    WHERE id IS NOT NULL GROUP BY id ORDER BY min(n)
  );
  -- Match static-import-bridge's exclusive locks in ascending section order.
  -- Read retirement in a separate statement AFTER all waits have finished.
  FOR section_id IN SELECT id FROM unnest(accepted_ids) AS sections(id) ORDER BY id LOOP
    PERFORM pg_advisory_xact_lock_shared(hashtext('life-ustc-section-lifecycle'), section_id);
  END LOOP;

  IF p_add THEN
    accepted_ids := ARRAY(
      SELECT s.id FROM unnest(accepted_ids) WITH ORDINALITY AS candidates(id, n)
      JOIN public."Section" AS s ON s.id = candidates.id
      WHERE s."retiredAt" IS NULL ORDER BY candidates.n
    );
    WITH added AS (
      INSERT INTO public."UserSectionSubscription" ("userId", "sectionId")
      SELECT actor, id FROM unnest(accepted_ids) AS sections(id)
      ON CONFLICT ("userId", "sectionId") DO NOTHING
      RETURNING "sectionId"
    )
    SELECT ARRAY(SELECT "sectionId" FROM added) INTO changed_ids;
  ELSE
    -- Retired sections remain removable and existing roles are never overwritten.
    WITH removed AS (
      DELETE FROM public."UserSectionSubscription"
      WHERE "userId" = actor AND "sectionId" = ANY(accepted_ids)
      RETURNING "sectionId"
    )
    SELECT ARRAY(SELECT "sectionId" FROM removed) INTO changed_ids;
  END IF;
  RETURN NEXT;
END
$function$;

REVOKE ALL ON FUNCTION
  public.change_section_subscriptions(integer[], boolean)
FROM PUBLIC;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT EXECUTE ON FUNCTION
      public.change_section_subscriptions(integer[], boolean)
    TO life_ustc_runtime;
  END IF;
END
$grants$;

COMMIT;
