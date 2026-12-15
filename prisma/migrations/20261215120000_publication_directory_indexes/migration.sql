-- Count articles per source and find the latest date without reading wide
-- article rows. Keep both sides of the current-revision visibility check.
CREATE INDEX CONCURRENTLY "Publication_directory_idx"
    ON "Publication" ("sourceId", "publishedAt" DESC, "publicationType", "currentRevisionId")
    WHERE "deletedAt" IS NULL;

-- Prisma binds the tombstone flag and types as parameters. A partial index
-- on those values would be unavailable to a generic prepared plan.
CREATE INDEX CONCURRENTLY "PublicationRevision_directory_visibility_idx"
    ON "PublicationRevision" ("isTombstone", "publicationType", "id");
