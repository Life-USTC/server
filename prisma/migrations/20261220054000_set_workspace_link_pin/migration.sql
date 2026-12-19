BEGIN;

CREATE FUNCTION public.set_workspace_link_pin(p_slug text, p_pinned boolean)
RETURNS text[]
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  actor text := NULLIF(current_setting('app.user_id', true), '');
  pinned_at timestamp;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'User context required' USING ERRCODE = '42501';
  END IF;
  IF NULLIF(btrim(p_slug), '') IS NULL OR p_pinned IS NULL THEN
    RAISE EXCEPTION 'Invalid pin' USING ERRCODE = '22023';
  END IF;

  -- The invariant applies to a user's entire selection, even when no pins exist.
  PERFORM pg_advisory_xact_lock(hashtext('life-ustc-workspace-link-pin'), hashtext(actor));
  IF p_pinned THEN
    -- Position a new choice after the last one even when writes share a millisecond.
    SELECT greatest(
      date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC'),
      max("createdAt") + interval '1 millisecond'
    ) INTO pinned_at
    FROM public."WorkspaceLinkPin" WHERE "userId" = actor;

    INSERT INTO public."WorkspaceLinkPin" (id, "userId", slug, "createdAt", "updatedAt")
    VALUES (gen_random_uuid()::text, actor, p_slug, pinned_at, pinned_at)
    ON CONFLICT ("userId", slug) DO NOTHING;
  ELSE
    DELETE FROM public."WorkspaceLinkPin" WHERE "userId" = actor AND slug = p_slug;
  END IF;

  -- Retain the four newest choices, including on the first write to a legacy
  -- selection that exceeded the limit under contention.
  DELETE FROM public."WorkspaceLinkPin" WHERE "userId" = actor AND slug IN (
    SELECT slug FROM public."WorkspaceLinkPin" WHERE "userId" = actor
    ORDER BY "createdAt" DESC, slug DESC OFFSET 4
  );

  RETURN ARRAY(
    SELECT slug FROM public."WorkspaceLinkPin" WHERE "userId" = actor
    ORDER BY "createdAt", slug
  );
END
$function$;

REVOKE ALL ON FUNCTION
  public.set_workspace_link_pin(text, boolean)
FROM PUBLIC;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT EXECUTE ON FUNCTION
      public.set_workspace_link_pin(text, boolean)
    TO life_ustc_runtime;
  END IF;
END
$grants$;

COMMIT;
