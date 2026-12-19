BEGIN;

-- A suspend targets a user. A lift targets one specific historical decision.
CREATE FUNCTION public.change_user_suspension(
  p_action text, p_target_id text, p_reason text, p_note text, p_expires_at timestamp
)
RETURNS TABLE (outcome text, suspension_id text, actor_reason text)
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  actor text := NULLIF(current_setting('app.user_id', true), '');
  subject text;
  decided_at timestamp;
BEGIN
  CASE p_action
    WHEN 'suspend' THEN
      subject := p_target_id;
    WHEN 'lift' THEN
      SELECT "userId" INTO subject FROM public."UserSuspension" WHERE id = p_target_id;
    ELSE
      RAISE EXCEPTION 'Invalid suspension action' USING ERRCODE = '22023';
  END CASE;

  -- Lock both accounts in the same order, including when two administrators
  -- act on each other. Check authority against a fresh snapshot after the wait.
  PERFORM id FROM public."User" WHERE id IN (actor, subject) ORDER BY id FOR NO KEY UPDATE;
  decided_at := date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC');
  IF NOT EXISTS (SELECT 1 FROM public."User" WHERE id = actor AND "isAdmin") THEN
    outcome := 'not_admin';
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT reason INTO actor_reason FROM public."UserSuspension"
  WHERE "userId" = actor AND "liftedAt" IS NULL AND ("expiresAt" IS NULL OR "expiresAt" > decided_at);
  IF FOUND THEN
    outcome := 'suspended';
  ELSIF NOT EXISTS (SELECT 1 FROM public."User" WHERE id = subject) THEN
    outcome := 'not_found';
  ELSIF p_action = 'suspend' AND subject = actor THEN
    outcome := 'cannot_suspend_self';
  ELSIF p_action = 'suspend' THEN
    UPDATE public."UserSuspension"
    SET "liftedAt" = decided_at, "liftedById" = actor
    WHERE "userId" = subject AND "liftedAt" IS NULL;

    INSERT INTO public."UserSuspension" (
      id, "userId", "createdById", "createdAt", reason, note, "expiresAt"
    ) VALUES (
      gen_random_uuid()::text, subject, actor, decided_at, p_reason, p_note, p_expires_at
    ) RETURNING id INTO suspension_id;
    outcome := 'changed';
  ELSE
    -- An old or repeated lift cannot rewrite the original attribution or
    -- affect a newer suspension. Only a real transition needs an audit row.
    UPDATE public."UserSuspension"
    SET "liftedAt" = decided_at, "liftedById" = actor
    WHERE id = p_target_id AND "userId" = subject AND "liftedAt" IS NULL;
    outcome := CASE WHEN FOUND THEN 'changed' ELSE 'unchanged' END;
    suspension_id := p_target_id;
  END IF;
  RETURN NEXT;
END
$function$;

REVOKE ALL ON FUNCTION
  public.change_user_suspension(text, text, text, text, timestamp)
FROM PUBLIC;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT EXECUTE ON FUNCTION
      public.change_user_suspension(text, text, text, text, timestamp)
    TO life_ustc_runtime;
  END IF;
END
$grants$;

COMMIT;
