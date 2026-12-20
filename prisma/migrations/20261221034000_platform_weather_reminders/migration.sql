BEGIN;

-- One opt-in schedule per owner. QQ can mirror a platform notification,
-- never a standalone schedule. Keep at most one chart payload per owner.
CREATE TABLE public."WeatherReminder" (
  "userId" text PRIMARY KEY REFERENCES public."User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  "dailyEnabled" boolean NOT NULL,
  "dailyTime" text NOT NULL CHECK ("dailyTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  "dailyCampus" text NOT NULL CHECK ("dailyCampus" IN ('ustc-main','ustc-gaoxin','both')),
  "dailyQQ" boolean NOT NULL,
  "rainEnabled" boolean NOT NULL,
  "rainCampus" text NOT NULL CHECK ("rainCampus" IN ('ustc-main','ustc-gaoxin')),
  "rainQQ" boolean NOT NULL,
  "dailyNextAt" timestamp(3),
  "rainNextAt" timestamp(3),
  "observedAt" timestamp(3),
  raining boolean,
  "dailyNoticeId" text,
  "dailyForecast" jsonb,
  "rainNoticeId" text,
  CHECK ("dailyEnabled" = ("dailyNextAt" IS NOT NULL) AND ("dailyEnabled" OR NOT "dailyQQ")),
  CHECK ("rainEnabled" = ("rainNextAt" IS NOT NULL) AND ("rainEnabled" OR NOT "rainQQ"))
);
CREATE INDEX "WeatherReminder_dailyNextAt_idx" ON public."WeatherReminder" ("dailyNextAt");
CREATE INDEX "WeatherReminder_rainNextAt_idx" ON public."WeatherReminder" ("rainNextAt");
REVOKE ALL ON TABLE public."WeatherReminder" FROM PUBLIC;
ALTER TABLE public."WeatherReminder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WeatherReminder" FORCE ROW LEVEL SECURITY;
CREATE POLICY "WeatherReminder_owner_isolation" ON public."WeatherReminder" FOR ALL
  USING ("userId" = nullif(current_setting('app.user_id',true),''))
  WITH CHECK ("userId" = nullif(current_setting('app.user_id',true),''));

CREATE FUNCTION public.list_due_weather_recipients(after_id text,batch_size integer,as_of timestamp)
RETURNS TABLE(id text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT "userId" FROM public."WeatherReminder"
  WHERE ("dailyNextAt"<=as_of OR "rainNextAt"<=as_of) AND (after_id IS NULL OR "userId">after_id)
  ORDER BY "userId" LIMIT least(greatest(batch_size,1),100);
$$;
REVOKE EXECUTE ON FUNCTION public.list_due_weather_recipients(text,integer,timestamp) FROM PUBLIC;
DO $$
BEGIN
  IF to_regrole('life_ustc_runtime') IS NOT NULL THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON public."WeatherReminder" TO life_ustc_runtime;
  END IF;
  IF to_regrole('life_ustc_function_owner') IS NOT NULL THEN
    GRANT SELECT ("userId","dailyNextAt","rainNextAt") ON public."WeatherReminder" TO life_ustc_function_owner;
    CREATE POLICY "WeatherReminder_recipients" ON public."WeatherReminder" FOR SELECT TO life_ustc_function_owner USING (true);
    ALTER FUNCTION public.list_due_weather_recipients(text,integer,timestamp) OWNER TO life_ustc_function_owner;
    REVOKE EXECUTE ON FUNCTION public.list_due_weather_recipients(text,integer,timestamp) FROM life_ustc_function_owner;
  END IF;
  IF to_regrole('life_ustc_maintenance_runtime') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.list_due_weather_recipients(text,integer,timestamp) TO life_ustc_maintenance_runtime;
  END IF;
END;
$$;

COMMIT;
