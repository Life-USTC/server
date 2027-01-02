-- The December upgrades missed two released seeds. v1.99.0 included the
-- short-lived publication crawler. July had neither it nor the two read scopes.
WITH defaults AS (
  SELECT
    ARRAY[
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
      'workspace.todo:read', 'workspace.todo:write',
      'workspace.upload:read', 'workspace.upload:write',
      'publication.ingest:read', 'publication.ingest:write',
      'admin:read', 'admin:write'
    ] AS crawler_scopes,
    ARRAY[
      'openid', 'profile', 'email', 'offline_access',
      'account.client-activity:read',
      'account.profile:read', 'account.profile:write',
      'catalog.bus:read',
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
      'workspace.saved-item:read', 'workspace.saved-item:write',
      'workspace.overview:read', 'workspace.overview:write',
      'workspace.schedule:read', 'workspace.schedule:write',
      'workspace.subscription:read', 'workspace.subscription:write',
      'workspace.young-subscription:read', 'workspace.young-subscription:write',
      'workspace.notification:read', 'workspace.notification:write',
      'workspace.notification-preference:read', 'workspace.notification-preference:write',
      'workspace.notice-keyword:read', 'workspace.notice-keyword:write',
      'workspace.reminder:read', 'workspace.reminder:write',
      'workspace.young-notification:read', 'workspace.young-notification:write',
      'workspace.todo:read', 'workspace.todo:write',
      'workspace.upload:read', 'workspace.upload:write',
      'admin:read', 'admin:write'
    ] AS current_scopes
)
UPDATE public."oauthResource" AS r
SET "allowedScopes" = d.current_scopes,
    "updatedAt" = clock_timestamp() AT TIME ZONE 'UTC'
FROM defaults AS d
WHERE r.identifier ~ '^https?://[^/]+/api/(auth|mcp|graphql)$'
  AND r.name = r.identifier
  AND r."policyVersion" = 1
  AND r."allowedScopes" IN (
    d.crawler_scopes,
    ARRAY(SELECT scope FROM unnest(d.crawler_scopes) scope WHERE scope NOT IN (
      'account.client-activity:read', 'workspace.calendar-feed:read',
      'publication.ingest:read', 'publication.ingest:write'
    ))
  )
  AND NOT r.disabled
  AND NOT r."dpopBoundAccessTokensRequired"
  AND r."accessTokenTtl" IS NULL AND r."refreshTokenTtl" IS NULL
  AND r."signingAlgorithm" IS NULL AND r."signingKeyId" IS NULL
  -- Prisma and the provider represent absent JSON settings differently.
  AND (r."customClaims" IS NULL OR r."customClaims" IN ('null'::jsonb, '"null"'::jsonb))
  AND (r.metadata IS NULL OR r.metadata IN ('null'::jsonb, '"null"'::jsonb));
