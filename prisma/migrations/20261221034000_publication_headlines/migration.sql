-- Match the public headline order, including the position of undated items.
-- Keep this a single concurrent build so ingestion can continue.
CREATE INDEX CONCURRENTLY "Publication_headlines_idx"
ON "Publication" ("publishedAt" DESC NULLS LAST, "lastSeenAt" DESC, id)
WHERE "deletedAt" IS NULL;
