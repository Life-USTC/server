-- Existing revisions are populated by the versioned publication analysis sweep.
ALTER TABLE "PublicationAnalysis"
  ADD COLUMN "placeIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "markdownIndexed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "roomCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX "PublicationAnalysis_placeIds_idx"
  ON "PublicationAnalysis" USING GIN ("placeIds");
