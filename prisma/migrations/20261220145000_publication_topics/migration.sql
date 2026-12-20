-- Keep recomputable fields separate from both the immutable source revision
-- and the large trigram indexes on Publication.
CREATE TABLE public."PublicationAnalysis" (
  "revisionId" text PRIMARY KEY REFERENCES public."PublicationRevision"(id) ON UPDATE CASCADE ON DELETE CASCADE,
  version integer NOT NULL,
  topics text[] NOT NULL,
  "keywordText" text NOT NULL
);
CREATE INDEX "PublicationAnalysis_topics_idx" ON public."PublicationAnalysis" USING GIN (topics);
ALTER TABLE public."PublicationAnalysis" ENABLE ROW LEVEL SECURITY;

CREATE TABLE public."UserNoticeKeyword" (
  "userId" text NOT NULL REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE,
  keyword text NOT NULL CHECK (length(keyword) BETWEEN 2 AND 40),
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("userId",keyword)
);
CREATE TABLE public."UserNoticeRead" (
  "userId" text NOT NULL REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE,
  "groupKey" text NOT NULL,
  "readAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("userId","groupKey")
);

DO $$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['UserNoticeKeyword','UserNoticeRead'] LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC',tab);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL
      USING ("userId" = NULLIF(current_setting(''app.user_id'',true),''''))
      WITH CHECK ("userId" = NULLIF(current_setting(''app.user_id'',true),''''))',tab||'_owner_isolation',tab);
  END LOOP;
  IF to_regrole('life_ustc_runtime') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE ON public."PublicationAnalysis" TO life_ustc_runtime;
    CREATE POLICY "PublicationAnalysis_runtime_access" ON public."PublicationAnalysis"
      FOR ALL TO life_ustc_runtime USING (true) WITH CHECK (true);
    GRANT SELECT, INSERT, DELETE ON public."UserNoticeKeyword", public."UserNoticeRead" TO life_ustc_runtime;
  END IF;
END;
$$;
