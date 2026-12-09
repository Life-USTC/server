BEGIN;

-- Live writes already project via the previous migration. Use the same
-- restricted owner as the snapshot in provisioned databases.
DO $roles$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'life_ustc_function_owner') THEN
    SET LOCAL ROLE life_ustc_function_owner;
  END IF;
END
$roles$;

WITH latest AS MATERIALIZED (
  SELECT "userId", max("occurredAt") AS last_seen_at
  FROM public."FeatureOperationEvent"
  WHERE "userId" IS NOT NULL
    AND "occurredAt" >= (statement_timestamp() AT TIME ZONE 'UTC')::timestamp(3) - interval '30 days'
  GROUP BY "userId"
), surviving_accounts AS (
  SELECT account.id, latest.last_seen_at
  FROM latest
  JOIN public."User" AS account ON account.id = latest."userId"
  ORDER BY account.id
  FOR KEY SHARE OF account
)
INSERT INTO public."AccountActivity" AS activity ("userId", "lastSeenAt")
SELECT id, last_seen_at FROM surviving_accounts ORDER BY id
ON CONFLICT ("userId") DO UPDATE
  SET "lastSeenAt" = EXCLUDED."lastSeenAt"
  WHERE activity."lastSeenAt" < EXCLUDED."lastSeenAt";

RESET ROLE;

CREATE OR REPLACE FUNCTION public.refresh_prometheus_activity_snapshot() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET row_security = on AS $fn$
DECLARE
  v_now timestamp(3) := (statement_timestamp() AT TIME ZONE 'UTC')::timestamp(3);
  v_first timestamp(3);
  v_users jsonb;
  v_activity jsonb;
  v_account_activity_shadow jsonb;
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
  ), account_activity_shadow AS (
    -- Compare against the same MVCC snapshot and time as the raw event total.
    SELECT count(*) FILTER (WHERE occurred_at >= v_now - interval '24 hours') AS day,
      count(*) FILTER (WHERE occurred_at >= v_now - interval '7 days') AS week,
      count(occurred_at) AS month
    FROM (
      SELECT CASE WHEN account."lastSeenAt" <= v_now THEN account."lastSeenAt" ELSE (
        -- A future-dated observation must not mask earlier qualifying activity.
        SELECT event."occurredAt" FROM public."FeatureOperationEvent" AS event
        WHERE event."userId" = account."userId"
          AND event."occurredAt" BETWEEN v_now - interval '30 days' AND v_now
        ORDER BY event."occurredAt" DESC
        LIMIT 1
      ) END AS occurred_at
      FROM public."AccountActivity" AS account
      WHERE account."lastSeenAt" >= v_now - interval '30 days'
    ) AS eligible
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
  ), (
    SELECT jsonb_agg(
      jsonb_build_object('window', w.name, 'active_users',
        CASE WHEN v_first IS NOT NULL THEN w.total END) ORDER BY w.name
    )
    FROM account_activity_shadow u
    CROSS JOIN LATERAL (VALUES ('24h', u.day), ('7d', u.week), ('30d', u.month)) w(name, total)
  )
  INTO v_users, v_activity, v_account_activity_shadow;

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
    'users', v_users, 'feature_activity', v_activity, 'oauth_summary', v_oauth,
    'account_activity_shadow', v_account_activity_shadow
  );
  INSERT INTO public."PrometheusMetricsCache" (id, "generatedAt", payload, "updatedAt")
  VALUES (1, v_now, v_cache, v_now)
  ON CONFLICT (id) DO UPDATE SET "generatedAt" = EXCLUDED."generatedAt",
    payload = EXCLUDED.payload, "updatedAt" = EXCLUDED."updatedAt";

  RETURN true;
END $fn$;

CREATE OR REPLACE FUNCTION public.maintain_observability_event_retention(
  p_now timestamp(3) without time zone,
  p_batch_size integer
)
RETURNS TABLE (
  feature_rows_deleted bigint,
  issue_rows_deleted bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_feature_rows_deleted bigint;
  v_issue_rows_deleted bigint;
BEGIN
  IF p_now IS NULL THEN
    RAISE EXCEPTION 'now must not be null' USING ERRCODE = '22004';
  END IF;
  IF p_now > (pg_catalog.statement_timestamp() AT TIME ZONE 'UTC') THEN
    RAISE EXCEPTION 'now must not be in the future' USING ERRCODE = '22023';
  END IF;
  IF p_batch_size IS NULL OR p_batch_size < 1 OR p_batch_size > 1000 THEN
    RAISE EXCEPTION 'batch size must be between 1 and 1000' USING ERRCODE = '22023';
  END IF;

  WITH candidates AS (
    SELECT source."id"
    FROM public."FeatureOperationEvent" AS source
    WHERE source."occurredAt" < p_now - interval '90 days'
    ORDER BY source."occurredAt", source."id"
    LIMIT p_batch_size
    FOR UPDATE OF source SKIP LOCKED
  )
  DELETE FROM public."FeatureOperationEvent" AS target
  USING candidates
  WHERE target."id" = candidates."id";
  GET DIAGNOSTICS v_feature_rows_deleted = ROW_COUNT;

  WITH candidates AS (
    SELECT source."id"
    FROM public."RuntimeIssueEvent" AS source
    WHERE source."occurredAt" < p_now - interval '90 days'
    ORDER BY source."occurredAt", source."id"
    LIMIT p_batch_size
    FOR UPDATE OF source SKIP LOCKED
  )
  DELETE FROM public."RuntimeIssueEvent" AS target
  USING candidates
  WHERE target."id" = candidates."id";
  GET DIAGNOSTICS v_issue_rows_deleted = ROW_COUNT;

  WITH candidates AS (
    SELECT source."userId"
    FROM public."AccountActivity" AS source
    WHERE source."lastSeenAt" < p_now - interval '90 days'
    ORDER BY source."lastSeenAt", source."userId"
    LIMIT p_batch_size
    FOR UPDATE OF source SKIP LOCKED
  )
  DELETE FROM public."AccountActivity" AS target
  USING candidates
  WHERE target."userId" = candidates."userId";

  RETURN QUERY SELECT v_feature_rows_deleted, v_issue_rows_deleted;
END;
$function$;

COMMIT;
