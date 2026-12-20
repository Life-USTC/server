-- Only advance the unmodified first-party scope vocabulary. Do not alter
-- custom policies, client registrations, grants, consent or issued tokens.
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
)
UPDATE public."oauthResource" r
SET "allowedScopes" = d.current_scopes[:array_position(d.current_scopes,'workspace.reminder:read')-1]
  || ARRAY['workspace.notice-keyword:read','workspace.notice-keyword:write']
  || d.current_scopes[array_position(d.current_scopes,'workspace.reminder:read'):],
    "updatedAt" = clock_timestamp() AT TIME ZONE 'UTC'
FROM defaults d
WHERE r.identifier ~ '^https?://[^/]+/api/(auth|mcp|graphql)$' AND r."policyVersion"=1
  AND r."allowedScopes" = d.current_scopes;
