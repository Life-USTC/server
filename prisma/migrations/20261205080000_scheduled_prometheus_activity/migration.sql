BEGIN;

CREATE FUNCTION public.refresh_prometheus_activity_snapshot() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET row_security = on AS $fn$
DECLARE
  v_now timestamp(3) := (statement_timestamp() AT TIME ZONE 'UTC')::timestamp(3);
  v_first timestamp(3);
  v_users jsonb;
  v_activity jsonb;
  v_oauth jsonb;
  v_cache jsonb;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('life-ustc.prometheus-metrics-cache', 0)) THEN
    RETURN false;
  END IF;

  -- Suppress duplicate deliveries while allowing for minute-trigger jitter.
  IF EXISTS (
    SELECT FROM public."PrometheusMetricsCache"
    WHERE id = 1 AND "generatedAt" > v_now - interval '45 seconds'
  ) THEN
    RETURN false;
  END IF;

  SELECT min("occurredAt") INTO v_first
  FROM public."FeatureOperationEvent" WHERE "occurredAt" <= v_now;

  -- A user is active in a window exactly when their latest event is inside it.
  -- Retain null user IDs here so anonymous-only dimensions still emit zeros.
  WITH latest AS MATERIALIZED (
    SELECT feature, protocol, "userId", max("occurredAt") AS occurred_at
    FROM public."FeatureOperationEvent"
    WHERE "occurredAt" BETWEEN v_now - interval '30 days' AND v_now
    GROUP BY feature, protocol, "userId"
  ), per_user AS (
    SELECT max(occurred_at) AS occurred_at FROM latest
    WHERE "userId" IS NOT NULL
    GROUP BY "userId"
  ), users AS (
    SELECT count(*) FILTER (WHERE occurred_at >= v_now - interval '24 hours') AS day,
      count(*) FILTER (WHERE occurred_at >= v_now - interval '7 days') AS week,
      count(*) AS month
    FROM per_user
  ), per_dimension AS (
    SELECT feature, protocol,
      count("userId") FILTER (WHERE occurred_at >= v_now - interval '24 hours') AS day,
      count("userId") FILTER (WHERE occurred_at >= v_now - interval '7 days') AS week,
      count("userId") AS month
    FROM latest GROUP BY feature, protocol
  )
  SELECT (
    SELECT jsonb_agg(
      jsonb_build_object('window', w.name, 'active_users',
        CASE WHEN v_first IS NOT NULL THEN w.total END) ORDER BY w.name
    )
    FROM users u CROSS JOIN LATERAL (VALUES ('24h', u.day), ('7d', u.week), ('30d', u.month)) w(name, total)
  ), (
    SELECT coalesce(jsonb_agg(
      jsonb_build_object('window', w.name, 'feature', d.feature, 'protocol', d.protocol, 'users', w.total)
      ORDER BY w.name, d.feature, d.protocol
    ), '[]')
    FROM per_dimension d CROSS JOIN LATERAL (VALUES ('24h', d.day), ('7d', d.week), ('30d', d.month)) w(name, total)
  )
  INTO v_users, v_activity;

  WITH latest AS (
    SELECT max("lastUsedAt") AS used_at FROM public."OAuthGrantUsageDaily"
    WHERE "lastUsedAt" BETWEEN v_now - interval '30 days' AND v_now
    GROUP BY "clientId"
  ), clients AS (
    SELECT count(*) FILTER (WHERE used_at >= v_now - interval '24 hours') AS day,
      count(*) FILTER (WHERE used_at >= v_now - interval '7 days') AS week,
      count(*) AS month
    FROM latest
  )
  SELECT jsonb_agg(jsonb_build_object('window', w.name, 'active_clients', w.total) ORDER BY w.name)
  INTO v_oauth
  FROM clients c CROSS JOIN LATERAL (VALUES ('24h', c.day), ('7d', c.week), ('30d', c.month)) w(name, total);

  v_cache := jsonb_build_object(
    'first_feature_recorded_at', to_char(v_first, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'summary', jsonb_build_object(
      'users', (SELECT count(*) FROM public."User"),
      'comments', (SELECT count(*) FROM public."Comment"),
      'homeworks', (SELECT count(*) FROM public."Homework"),
      'oauth_clients', (SELECT count(*) FROM public."OAuthClient"),
      'active_suspensions', (SELECT count(*) FROM public."UserSuspension" WHERE "liftedAt" IS NULL)
    ),
    'users', v_users, 'feature_activity', v_activity, 'oauth_summary', v_oauth
  );
  INSERT INTO public."PrometheusMetricsCache" (id, "generatedAt", payload, "updatedAt")
  VALUES (1, v_now, v_cache, v_now)
  ON CONFLICT (id) DO UPDATE SET "generatedAt" = EXCLUDED."generatedAt",
    payload = EXCLUDED.payload, "updatedAt" = EXCLUDED."updatedAt";

  RETURN true;
END $fn$;

REVOKE ALL ON FUNCTION public.refresh_prometheus_activity_snapshot() FROM PUBLIC;

DO $roles$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'life_ustc_function_owner') THEN
    ALTER FUNCTION public.refresh_prometheus_activity_snapshot() OWNER TO life_ustc_function_owner;
    GRANT EXECUTE ON FUNCTION public.refresh_prometheus_activity_snapshot() TO life_ustc_function_owner;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'life_ustc_maintenance_runtime') THEN
    GRANT EXECUTE ON FUNCTION public.refresh_prometheus_activity_snapshot() TO life_ustc_maintenance_runtime;
  END IF;
END $roles$;

CREATE OR REPLACE FUNCTION public.read_prometheus_metrics_snapshot()
RETURNS TABLE ("generatedAt" timestamp(3) without time zone, payload jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_now timestamp(3) := (statement_timestamp() AT TIME ZONE 'UTC')::timestamp(3);
  v_at timestamp(3);
  v_cache jsonb;
BEGIN
  SELECT cache."generatedAt", cache.payload INTO v_at, v_cache
  FROM public."PrometheusMetricsCache" cache WHERE id = 1;

  -- Recover on initial install or when scheduled refreshes have been missed.
  IF v_at IS NULL OR v_at < v_now - interval '120 seconds' THEN
    IF NOT public.refresh_prometheus_activity_snapshot() THEN
      RAISE EXCEPTION 'prometheus activity refresh is busy' USING ERRCODE = '55P03';
    END IF;

    SELECT cache."generatedAt", cache.payload INTO v_at, v_cache
    FROM public."PrometheusMetricsCache" cache WHERE id = 1;
  END IF;

  RETURN QUERY SELECT v_now, v_cache || jsonb_build_object(
    'schema_version', 2,
    'activity_generated_at', to_char(v_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'counter_started_at', (SELECT to_char("startedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') FROM public."PrometheusCounterEpoch" WHERE id = 1),
    'counters', (SELECT coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'labels', labels::jsonb, 'value', value) ORDER BY kind, labels), '[]') FROM public."PrometheusCounter")
  );
END $fn$;

COMMIT;
