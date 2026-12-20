CREATE TABLE public."SavedItem" (
  id text PRIMARY KEY,
  "userId" text NOT NULL REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE,
  "savedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sectionJwId" integer REFERENCES public."Section"("jwId") ON UPDATE CASCADE ON DELETE CASCADE,
  "courseJwId" integer REFERENCES public."Course"("jwId") ON UPDATE CASCADE ON DELETE CASCADE,
  "teacherId" integer REFERENCES public."Teacher"("id") ON UPDATE CASCADE ON DELETE CASCADE,
  "eventYoungId" text REFERENCES public."YoungEvent"("youngId") ON UPDATE CASCADE ON DELETE CASCADE,
  "publicationId" text REFERENCES public."Publication"("id") ON UPDATE CASCADE ON DELETE CASCADE,
  "roomCode" text,
  CONSTRAINT "SavedItem_one_target" CHECK (num_nonnulls("sectionJwId", "courseJwId", "teacherId", "eventYoungId", "publicationId", "roomCode") = 1),
  CONSTRAINT "SavedItem_room_code" CHECK (length("roomCode") BETWEEN 1 AND 64 AND "roomCode" ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$')
);
CREATE INDEX "SavedItem_userId_savedAt_id_idx" ON public."SavedItem" ("userId", "savedAt" DESC, id);
CREATE UNIQUE INDEX "SavedItem_sectionJwId_userId_key" ON public."SavedItem" ("sectionJwId", "userId") WHERE "sectionJwId" IS NOT NULL;
CREATE UNIQUE INDEX "SavedItem_courseJwId_userId_key" ON public."SavedItem" ("courseJwId", "userId") WHERE "courseJwId" IS NOT NULL;
CREATE UNIQUE INDEX "SavedItem_teacherId_userId_key" ON public."SavedItem" ("teacherId", "userId") WHERE "teacherId" IS NOT NULL;
CREATE UNIQUE INDEX "SavedItem_eventYoungId_userId_key" ON public."SavedItem" ("eventYoungId", "userId") WHERE "eventYoungId" IS NOT NULL;
CREATE UNIQUE INDEX "SavedItem_publicationId_userId_key" ON public."SavedItem" ("publicationId", "userId") WHERE "publicationId" IS NOT NULL;
CREATE UNIQUE INDEX "SavedItem_roomCode_userId_key" ON public."SavedItem" ("roomCode", "userId") WHERE "roomCode" IS NOT NULL;

REVOKE ALL ON TABLE public."SavedItem" FROM PUBLIC;
ALTER TABLE public."SavedItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."SavedItem" FORCE ROW LEVEL SECURITY;
CREATE POLICY "SavedItem_owner_isolation" ON public."SavedItem" FOR ALL
  USING ("userId" = NULLIF(current_setting('app.user_id', true), ''))
  WITH CHECK ("userId" = NULLIF(current_setting('app.user_id', true), ''));

DO $$
BEGIN
  IF to_regrole('life_ustc_runtime') IS NOT NULL THEN
    GRANT SELECT, INSERT, DELETE ON public."SavedItem" TO life_ustc_runtime;
  END IF;
END;
$$;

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
    'workspace.notice-keyword:read', 'workspace.notice-keyword:write',
    'workspace.reminder:read', 'workspace.reminder:write',
    'workspace.young-notification:read', 'workspace.young-notification:write',
    'workspace.todo:read', 'workspace.todo:write',
    'workspace.upload:read', 'workspace.upload:write',
    'admin:read', 'admin:write'
  ] AS current_scopes
)
UPDATE public."oauthResource" r
SET "allowedScopes" = d.current_scopes[:array_position(d.current_scopes,'workspace.overview:read')-1]
  || ARRAY['workspace.saved-item:read','workspace.saved-item:write']
  || d.current_scopes[array_position(d.current_scopes,'workspace.overview:read'):],
    "updatedAt" = clock_timestamp() AT TIME ZONE 'UTC'
FROM defaults d
WHERE r.identifier ~ '^https?://[^/]+/api/(auth|mcp|graphql)$' AND r."policyVersion"=1
  AND r."allowedScopes" = d.current_scopes;
