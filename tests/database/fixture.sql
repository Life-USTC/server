-- Add data the ordinary development seed does not create. All IDs are synthetic.
BEGIN;
SELECT id AS student FROM "User" WHERE email = 'dev-user@debug.local' \gset
SELECT id AS admin FROM "User" WHERE email = 'dev-admin@debug.local' \gset

INSERT INTO "SavedItem" (id, "userId", "courseJwId")
VALUES ('upgrade-course', :'student', 9901002);
INSERT INTO "Todo" (id, "userId", title, "updatedAt")
VALUES ('upgrade-private', :'admin', 'Private reminder', now());
INSERT INTO "NotificationPreference" ("userId", channel, categories)
VALUES (:'student', 'inbox', ARRAY['changes']);

INSERT INTO "oauthResource" (id, identifier, name, "allowedScopes")
SELECT endpoint, endpoint, endpoint, ARRAY(SELECT jsonb_array_elements_text(:'scopes'::jsonb))
FROM (VALUES ('https://ci.example.test/api/auth'), ('https://ci.example.test/api/mcp'),
             ('https://ci.example.test/api/graphql')) AS resources(endpoint);
INSERT INTO "oauthResource" (id, identifier, name, "allowedScopes")
SELECT endpoint, endpoint, endpoint, ARRAY['account.profile:read']
FROM (VALUES ('https://custom.example.test/api/auth')) AS custom(endpoint);
COMMIT;
