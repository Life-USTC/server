-- Replies and reactions only read the parent. They can proceed together,
-- while moderation and deletion must still wait until the interaction commits.
-- Keep the original signature, restricted owner, policy and grants.
CREATE OR REPLACE FUNCTION public.lock_comment_reply_parent(p_comment_id text)
RETURNS TABLE (id text)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
SET app.comment_reply_lock = 'on'
AS $function$
  SELECT parent."id"
  FROM public."Comment" AS parent
  WHERE parent."id" = p_comment_id
    AND EXISTS (
      SELECT 1 FROM public."User" AS actor
      WHERE actor."id" = NULLIF(current_setting('app.user_id', true), '')
        AND NOT EXISTS (
          SELECT 1 FROM public."UserSuspension" AS suspension
          WHERE suspension."userId" = actor."id"
            AND suspension."liftedAt" IS NULL
            AND (suspension."expiresAt" IS NULL OR suspension."expiresAt" > CURRENT_TIMESTAMP)
        )
    )
    AND (
      parent."status" = 'active'
      OR parent."userId" = NULLIF(current_setting('app.user_id', true), '')
    )
  FOR SHARE OF parent;
$function$;
