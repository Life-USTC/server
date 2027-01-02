BEGIN;

ALTER TABLE "AgentRun"
    ADD COLUMN "problem" TEXT,
    ADD COLUMN "revisionId" TEXT;

CREATE INDEX "AgentRun_revisionId_startedAt_idx" ON "AgentRun"("revisionId", "startedAt");
CREATE INDEX "PublicationAgentJob_runId_idx" ON "PublicationAgentJob"("runId");

COMMIT;
