-- Preserve the headline order in both directions. The trailing columns let
-- deep pages check eligibility before fetching any article or revision data.
CREATE INDEX CONCURRENTLY "Publication_public_order_idx"
  ON public."Publication" ("publishedAt" DESC NULLS LAST, "lastSeenAt" DESC, id,
                           "publicationType", "currentRevisionId", "sourceId")
  WHERE "deletedAt" IS NULL;
