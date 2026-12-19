-- Better Auth creates missing resource policies but does not update them on
-- restart. Advance only unmodified first-party defaults from the three
-- previous scope sets. Client registrations, consents and tokens are separate.
WITH defaults AS (
  SELECT ARRAY[
    'openid', 'profile', 'email', 'offline_access',
    'account.client-activity:read',
    'account.profile:read', 'account.profile:write',
    'catalog.bus:read', 'catalog.bus:write',
    'catalog.course:read', 'catalog.course:write',
    'catalog.exam:read', 'catalog.exam:write',
    'catalog.link:read', 'catalog.link:write',
    'catalog.schedule:read', 'catalog.schedule:write',
    'catalog.section:read', 'catalog.section:write',
    'catalog.teacher:read', 'catalog.teacher:write',
    'community.comment:read', 'community.comment:write',
    'community.description:read', 'community.description:write',
    'community.section-homework:read', 'community.section-homework:write',
    'community.user:read', 'community.user:write',
    'workspace.bus-preferences:read', 'workspace.bus-preferences:write',
    'workspace.calendar:read', 'workspace.calendar:write',
    'workspace.calendar-feed:read',
    'workspace.exam:read', 'workspace.exam:write',
    'workspace.homework:read', 'workspace.homework:write',
    'workspace.link-pin:read', 'workspace.link-pin:write',
    'workspace.overview:read', 'workspace.overview:write',
    'workspace.schedule:read', 'workspace.schedule:write',
    'workspace.subscription:read', 'workspace.subscription:write',
    'workspace.young-subscription:read', 'workspace.young-subscription:write',
    'workspace.notification:read', 'workspace.notification:write',
    'workspace.notification-preference:read', 'workspace.notification-preference:write',
    'workspace.reminder:read', 'workspace.reminder:write',
    'workspace.young-notification:read', 'workspace.young-notification:write',
    'workspace.todo:read', 'workspace.todo:write',
    'workspace.upload:read', 'workspace.upload:write',
    'admin:read', 'admin:write'
  ] AS current_scopes
), previous AS (
  SELECT current_scopes,
    ARRAY(SELECT s FROM unnest(current_scopes) s
      WHERE s NOT LIKE 'workspace.reminder:%' AND s NOT LIKE 'workspace.notification-preference:%') AS campus,
    ARRAY(SELECT s FROM unnest(current_scopes) s
      WHERE s NOT LIKE 'workspace.reminder:%' AND s NOT LIKE 'workspace.notification%') AS activities,
    ARRAY(SELECT s FROM unnest(current_scopes) s
      WHERE s NOT LIKE 'workspace.reminder:%' AND s NOT LIKE 'workspace.notification%'
        AND s NOT LIKE 'workspace.young-%') AS original
  FROM defaults
)
UPDATE public."oauthResource" r
SET "allowedScopes" = p.current_scopes, "updatedAt" = clock_timestamp() AT TIME ZONE 'UTC'
FROM previous p
WHERE r.identifier ~ '^https?://[^/]+/api/(auth|mcp|graphql)$' AND r."policyVersion"=1
  AND r."allowedScopes" IN (p.campus,p.activities,p.original);
