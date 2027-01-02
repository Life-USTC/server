BEGIN READ ONLY;
SELECT count(*) = 3 AND bool_and(to_jsonb("allowedScopes") = :'scopes'::jsonb) AS defaults_match
FROM "oauthResource" WHERE identifier IN ('https://ci.example.test/api/auth',
  'https://ci.example.test/api/mcp', 'https://ci.example.test/api/graphql') \gset
\if :defaults_match
\else
  DO $$ BEGIN RAISE EXCEPTION 'Stored OAuth defaults differ from the provider'; END $$;
\endif

DO $$
DECLARE
  student text;
BEGIN
  SELECT id INTO STRICT student FROM "User" WHERE email = 'dev-user@debug.local' AND NOT "isAdmin";
  IF NOT EXISTS (SELECT FROM "Account" WHERE "userId" = student AND provider = 'credential'
                 AND issuer = 'local:credential' AND "providerAccountId" = student)
     OR NOT EXISTS (SELECT FROM "User" WHERE email = 'dev-admin@debug.local' AND "isAdmin") THEN
    RAISE EXCEPTION 'Seeded account identity changed';
  END IF;
  IF NOT EXISTS (SELECT FROM "SavedItem" WHERE id = 'upgrade-course' AND "courseJwId" = 9901002
                 AND "userId" = student)
     OR NOT EXISTS (SELECT FROM "NotificationPreference" WHERE "userId" = student
                    AND channel = 'inbox' AND categories = ARRAY['changes']) THEN
    RAISE EXCEPTION 'Favorite or notification preference lost';
  END IF;
  IF (SELECT count(*) FROM "UserSectionSubscription" s
      JOIN "Section" t ON t.id = s."sectionId"
      JOIN "NotificationCursor" c ON c."userId" = s."userId" AND c.topic = 'section'
         AND c.entity = s."sectionId"::text
      JOIN "NotificationWatch" w USING (topic, entity)
      WHERE s."userId" = student AND s.kind = 'regular' AND t."jwId" BETWEEN 9902001 AND 9902006
        AND w.followers = (SELECT count(*) FROM "NotificationCursor" x
                           WHERE x.topic = w.topic AND x.entity = w.entity)) <> 6 THEN
    RAISE EXCEPTION 'Section subscriptions, cursors or follower counts changed';
  END IF;
  IF NOT EXISTS (SELECT FROM "oauthResource" WHERE identifier = 'https://custom.example.test/api/auth'
                 AND "allowedScopes" = ARRAY['account.profile:read']) THEN
    RAISE EXCEPTION 'Custom OAuth policy changed';
  END IF;
END $$;
ROLLBACK;
