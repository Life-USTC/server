-- Only the plan check runs on this disposable copy of the seeded database.
-- More than one batch makes both missing and overly small limits observable.
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'life_ustc_test_plans' THEN
    RAISE EXCEPTION 'Expected a disposable workflow database';
  END IF;
END $$;

INSERT INTO "PublicationSource" (id, name, "updatedAt")
VALUES ('plan-source', 'Query plans', now());

INSERT INTO "Publication" (id, "sourceId", "canonicalUrl", title, "publicationType", "updatedAt")
SELECT 'plan-' || n, 'plan-source', 'https://plans.example/' || n, 'Story ' || n, 'news', now()
FROM generate_series(1, 64) n;

INSERT INTO "PublicationRevision" (id, "publicationId", "revisionHash", "observedAt", "publicationType")
SELECT id, id, repeat('a', 64), now(), 'news'
FROM "Publication" WHERE "sourceId" = 'plan-source';

UPDATE "Publication" SET "currentRevisionId" = id WHERE "sourceId" = 'plan-source';

INSERT INTO "PublicationAnalysis" ("revisionId", version, topics, "keywordText")
SELECT id, 1, '{}', title FROM "Publication" WHERE "sourceId" = 'plan-source';

INSERT INTO "PublicationImageSource" (id, url, "updatedAt")
SELECT id, "canonicalUrl" || '.jpg', now() FROM "Publication" WHERE "sourceId" = 'plan-source';

INSERT INTO "PublicationRevisionImageSource" ("revisionId", "imageSourceId")
SELECT id, id FROM "Publication" WHERE "sourceId" = 'plan-source';
COMMIT;

-- Collect statistics before timing the first read on this short-lived database.
ANALYZE "Publication", "PublicationRevision", "PublicationAnalysis",
  "PublicationImageSource", "PublicationRevisionImageSource";
