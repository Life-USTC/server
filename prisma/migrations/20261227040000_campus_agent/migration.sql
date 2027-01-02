-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'admin_campus_review';

-- CreateTable
CREATE TABLE "AgentRun" (
    "id" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "tools" TEXT[] NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "cachedTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "elapsedMs" INTEGER,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "AgentRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentBudget" (
    "bucket" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "runs" INTEGER NOT NULL,

    CONSTRAINT "AgentBudget_pkey" PRIMARY KEY ("bucket","day")
);

-- CreateTable
CREATE TABLE "PublicationAgentControl" (
    "key" TEXT NOT NULL,
    "enabledAt" TIMESTAMP(3),
    "archiveDays" INTEGER NOT NULL DEFAULT 30,
    "dailyLimit" INTEGER NOT NULL DEFAULT 200,
    "scanBefore" TEXT,
    "scanFinished" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicationAgentControl_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "PublicationAgentJob" (
    "revisionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "live" BOOLEAN NOT NULL DEFAULT false,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "runId" TEXT,
    "nextAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "problem" TEXT,
    "proposal" JSONB,

    CONSTRAINT "PublicationAgentJob_pkey" PRIMARY KEY ("revisionId","version")
);

-- CreateTable
CREATE TABLE "CampusBrief" (
    "revisionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "approvedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "intent" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "tags" TEXT[] NOT NULL,
    "highlights" TEXT[] NOT NULL,
    "imageIds" TEXT[] NOT NULL,

    CONSTRAINT "CampusBrief_pkey" PRIMARY KEY ("revisionId")
);

-- CreateTable
CREATE TABLE "CampusItem" (
    "revisionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "occurrence" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "change" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "imageId" TEXT,
    "youngId" TEXT,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "startDay" BOOLEAN NOT NULL DEFAULT false,
    "endDay" BOOLEAN NOT NULL DEFAULT false,
    "locations" TEXT[] NOT NULL,
    "audiences" TEXT[] NOT NULL,
    "tags" TEXT[] NOT NULL,
    "action" TEXT,
    "live" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "CampusItem_pkey" PRIMARY KEY ("revisionId","position")
);

-- CreateIndex
CREATE INDEX "AgentRun_startedAt_idx" ON "AgentRun"("startedAt");

-- CreateIndex
CREATE INDEX "AgentRun_purpose_startedAt_idx" ON "AgentRun"("purpose", "startedAt");

-- CreateIndex
CREATE INDEX "AgentBudget_day_idx" ON "AgentBudget"("day");

-- CreateIndex
CREATE INDEX "PublicationAgentJob_version_status_nextAt_idx" ON "PublicationAgentJob"("version", "status", "nextAt");

-- CreateIndex
CREATE INDEX "PublicationAgentJob_status_updatedAt_idx" ON "PublicationAgentJob"("status", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "CampusItem_occurrence_idx" ON "CampusItem"("occurrence");

-- CreateIndex
CREATE INDEX "CampusItem_startsAt_idx" ON "CampusItem"("startsAt");

-- CreateIndex
CREATE INDEX "CampusItem_endsAt_idx" ON "CampusItem"("endsAt");

-- CreateIndex
CREATE INDEX "CampusItem_youngId_idx" ON "CampusItem"("youngId");

-- CreateIndex
CREATE INDEX "CampusItem_tags_idx" ON "CampusItem" USING GIN ("tags");

-- AddForeignKey
ALTER TABLE "PublicationAgentJob" ADD CONSTRAINT "PublicationAgentJob_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "PublicationRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampusBrief" ADD CONSTRAINT "CampusBrief_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "PublicationRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampusItem" ADD CONSTRAINT "CampusItem_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "CampusBrief"("revisionId") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE public."PublicationAgentControl"
  ADD CONSTRAINT "agent_batch_limits" CHECK ("dailyLimit" BETWEEN 1 AND 10000 AND "archiveDays" BETWEEN 0 AND 36500);
ALTER TABLE public."PublicationAgentJob"
  ADD CONSTRAINT "agent_job_status" CHECK (status IN ('queued', 'running', 'missing', 'failed', 'stale', 'published', 'partial', 'skipped'));
ALTER TABLE public."CampusItem"
  ADD CONSTRAINT "campus_item_kind" CHECK (kind IN ('activity', 'service_change', 'deadline')),
  ADD CONSTRAINT "campus_item_change" CHECK (change IN ('announcement', 'update', 'cancelled', 'resolved')),
  ADD CONSTRAINT "only_activity_young" CHECK ("youngId" IS NULL OR kind = 'activity'),
  ADD CONSTRAINT "campus_item_interval" CHECK ("endsAt" >= "startsAt");

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['AgentRun','AgentBudget','PublicationAgentControl',
                           'PublicationAgentJob','CampusBrief','CampusItem'] LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    IF to_regrole('life_ustc_runtime') IS NOT NULL THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE public.%I TO life_ustc_runtime', t);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO life_ustc_runtime USING (true) WITH CHECK (true)', t || '_runtime_access', t);
    END IF;
  END LOOP;
  IF to_regrole('life_ustc_runtime') IS NOT NULL THEN
    GRANT DELETE ON public."AgentRun", public."AgentBudget", public."CampusItem", public."CampusBrief" TO life_ustc_runtime;
  END IF;
END;
$$;
