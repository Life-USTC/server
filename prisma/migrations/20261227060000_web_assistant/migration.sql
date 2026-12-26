-- CreateTable
CREATE TABLE "UserAssistant" (
    "userId" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "stateId" TEXT NOT NULL,
    "personal" BOOLEAN NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "turns" JSONB NOT NULL,
    "question" TEXT,
    "runId" TEXT,
    "leaseUntil" TIMESTAMP(3),

    CONSTRAINT "UserAssistant_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "UserAssistant_expiresAt_idx" ON "UserAssistant"("expiresAt");

-- AddForeignKey
ALTER TABLE "UserAssistant" ADD CONSTRAINT "UserAssistant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

REVOKE ALL ON public."UserAssistant" FROM PUBLIC;
ALTER TABLE public."UserAssistant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."UserAssistant" FORCE ROW LEVEL SECURITY;
CREATE POLICY "UserAssistant_owner_isolation" ON public."UserAssistant" FOR ALL
  USING ("userId"=NULLIF(current_setting('app.user_id',true),''))
  WITH CHECK ("userId"=NULLIF(current_setting('app.user_id',true),''));

DO $$
BEGIN
  IF to_regrole('life_ustc_runtime') IS NOT NULL THEN
    ALTER POLICY "UserAssistant_owner_isolation" ON public."UserAssistant" TO life_ustc_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."UserAssistant" TO life_ustc_runtime;
  END IF;
  IF to_regrole('life_ustc_maintenance_runtime') IS NOT NULL THEN
    GRANT SELECT ("expiresAt"), DELETE ON TABLE public."UserAssistant" TO life_ustc_maintenance_runtime;
    CREATE POLICY "UserAssistant_due" ON public."UserAssistant"
      FOR SELECT TO life_ustc_maintenance_runtime USING ("expiresAt" <= (statement_timestamp() AT TIME ZONE 'UTC'));
    CREATE POLICY "UserAssistant_cleanup" ON public."UserAssistant"
      FOR DELETE TO life_ustc_maintenance_runtime USING ("expiresAt" <= (statement_timestamp() AT TIME ZONE 'UTC'));
  END IF;
END;
$$;
