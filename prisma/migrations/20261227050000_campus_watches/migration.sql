-- CreateTable
CREATE TABLE "UserCampusWatch" (
    "userId" TEXT NOT NULL,
    "occurrence" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "remindFrom" TIMESTAMP(3),

    CONSTRAINT "UserCampusWatch_pkey" PRIMARY KEY ("userId","occurrence")
);

-- AddForeignKey
ALTER TABLE "UserCampusWatch" ADD CONSTRAINT "UserCampusWatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

REVOKE ALL ON TABLE public."UserCampusWatch" FROM PUBLIC;
ALTER TABLE public."UserCampusWatch" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."UserCampusWatch" FORCE ROW LEVEL SECURITY;
CREATE POLICY "UserCampusWatch_owner_isolation" ON public."UserCampusWatch" FOR ALL
  USING ("userId"=NULLIF(current_setting('app.user_id',true),''))
  WITH CHECK ("userId"=NULLIF(current_setting('app.user_id',true),''));

DO $$
BEGIN
  IF to_regrole('life_ustc_runtime') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."UserCampusWatch" TO life_ustc_runtime;
  END IF;
END;
$$;
