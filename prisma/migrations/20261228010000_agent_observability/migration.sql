BEGIN;

ALTER TABLE "AgentRun"
    ADD COLUMN "problem" TEXT,
    ADD COLUMN "revisionId" TEXT;

CREATE INDEX "AgentRun_revisionId_startedAt_idx" ON "AgentRun"("revisionId", "startedAt");
CREATE INDEX "PublicationAgentJob_runId_idx" ON "PublicationAgentJob"("runId");

ALTER TABLE "PublicationAgentJob"
    DROP CONSTRAINT "agent_job_status",
    ADD CONSTRAINT "agent_job_status" CHECK (
        status IN ('queued', 'running', 'review', 'missing', 'failed', 'stale', 'approved', 'rejected', 'published', 'partial', 'skipped')
    );

COMMIT;
