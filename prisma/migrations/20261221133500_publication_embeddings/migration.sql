-- The marker records a successful Vectorize upsert, not public visibility.
ALTER TABLE public."PublicationAnalysis" ADD COLUMN "embeddingVersion" integer;
CREATE INDEX "PublicationAnalysis_pending_embedding_idx"
  ON public."PublicationAnalysis" ("revisionId" DESC) WHERE "embeddingVersion" IS NULL;
