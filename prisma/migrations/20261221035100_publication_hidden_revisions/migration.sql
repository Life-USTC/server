-- Only the exceptional revisions need a current-pointer lookup.
CREATE INDEX CONCURRENTLY "PublicationRevision_hidden_idx"
  ON public."PublicationRevision" (id)
  WHERE "isTombstone" OR "publicationType" NOT IN ('news', 'notice');
