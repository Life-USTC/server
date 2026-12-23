-- Keep the bounded topic labels beside the revision key, without keywordText.
-- Empty topic lists cannot satisfy a named topic filter.
CREATE INDEX CONCURRENTLY "PublicationAnalysis_topic_lookup_idx"
  ON public."PublicationAnalysis" ("revisionId", topics)
  WHERE topics <> '{}'::text[];
