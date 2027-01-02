\set ON_ERROR_STOP on

-- Production runtime role bootstrap. Run as postgres superuser after migrations.
-- Usage:
--   psql "$DATABASE_URL" -X --single-transaction \
--     --set=database_name=life-ustc \
--     --set=app_password='...' \
--     --set=auth_password='...' \
--     --set=maintenance_password='...' \
--     --file=prisma/roles/production-runtime-bootstrap.sql

SELECT current_database() = :'database_name' AS target_matches \gset
\if :target_matches
\else
  DO $$ BEGIN RAISE EXCEPTION 'Wrong target database'; END $$;
\endif

\if :{?runtime_objects_only}
  -- runtime-baseline.sql reuses the object grants in its own transaction.
\else
SELECT 'CREATE ROLE life_ustc_runtime'
WHERE NOT EXISTS (
  SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime'
) \gexec

SELECT 'CREATE ROLE life_ustc_auth_runtime'
WHERE NOT EXISTS (
  SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_auth_runtime'
) \gexec

SELECT 'CREATE ROLE life_ustc_maintenance_runtime'
WHERE NOT EXISTS (
  SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_maintenance_runtime'
) \gexec

-- Import login is provisioned separately; a new role starts without LOGIN.
SELECT 'CREATE ROLE life_ustc_importer'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_importer') \gexec

ALTER ROLE life_ustc_importer
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT NOBYPASSRLS;

SELECT 'CREATE ROLE life_ustc_function_owner'
WHERE NOT EXISTS (
  SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_function_owner'
) \gexec

ALTER ROLE life_ustc_runtime
  LOGIN
  PASSWORD :'app_password'
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOREPLICATION
  NOINHERIT
  NOBYPASSRLS;

ALTER ROLE life_ustc_auth_runtime
  LOGIN
  PASSWORD :'auth_password'
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOREPLICATION
  NOINHERIT
  NOBYPASSRLS;

ALTER ROLE life_ustc_maintenance_runtime
  LOGIN
  PASSWORD :'maintenance_password'
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOREPLICATION
  NOINHERIT
  NOBYPASSRLS;

ALTER ROLE life_ustc_function_owner
  NOLOGIN
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOREPLICATION
  NOINHERIT
  NOBYPASSRLS;

SELECT format('REVOKE %I FROM %I', parent.rolname, member.rolname)
FROM pg_auth_members
JOIN pg_roles AS member ON member.oid = pg_auth_members.member
JOIN pg_roles AS parent ON parent.oid = pg_auth_members.roleid
WHERE member.rolname IN (
  'life_ustc_runtime',
  'life_ustc_auth_runtime',
  'life_ustc_maintenance_runtime',
  'life_ustc_function_owner',
  'life_ustc_importer'
)
\gexec

SELECT format('REVOKE %I FROM %I', parent.rolname, member.rolname)
FROM pg_auth_members
JOIN pg_roles AS member ON member.oid = pg_auth_members.member
JOIN pg_roles AS parent ON parent.oid = pg_auth_members.roleid
WHERE parent.rolname IN (
  'life_ustc_runtime',
  'life_ustc_auth_runtime',
  'life_ustc_maintenance_runtime',
  'life_ustc_function_owner',
  'life_ustc_importer'
)
\gexec

ALTER DEFAULT PRIVILEGES
  REVOKE ALL ON TABLES
  FROM PUBLIC,
    life_ustc_runtime,
    life_ustc_auth_runtime,
    life_ustc_maintenance_runtime,
    life_ustc_function_owner,
    life_ustc_importer;
ALTER DEFAULT PRIVILEGES
  REVOKE ALL ON SEQUENCES
  FROM PUBLIC,
    life_ustc_runtime,
    life_ustc_auth_runtime,
    life_ustc_maintenance_runtime,
    life_ustc_function_owner,
    life_ustc_importer;
ALTER DEFAULT PRIVILEGES
  REVOKE EXECUTE ON FUNCTIONS
  FROM PUBLIC,
    life_ustc_runtime,
    life_ustc_auth_runtime,
    life_ustc_maintenance_runtime,
    life_ustc_function_owner,
    life_ustc_importer;
ALTER DEFAULT PRIVILEGES FOR ROLE life_ustc_function_owner
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
\endif

REVOKE ALL PRIVILEGES ON DATABASE :"database_name" FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;

REVOKE ALL PRIVILEGES ON DATABASE :"database_name" FROM life_ustc_runtime;
REVOKE ALL ON SCHEMA public FROM life_ustc_runtime;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM life_ustc_runtime;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM life_ustc_runtime;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM life_ustc_runtime;

REVOKE ALL PRIVILEGES ON DATABASE :"database_name" FROM life_ustc_auth_runtime;
REVOKE ALL ON SCHEMA public FROM life_ustc_auth_runtime;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM life_ustc_auth_runtime;
SELECT pg_catalog.format(
  'REVOKE ALL PRIVILEGES (%s) ON TABLE %I.%I FROM %I',
  pg_catalog.string_agg(
    pg_catalog.format('%I', attribute.attname),
    ', ' ORDER BY attribute.attnum
  ),
  namespace.nspname,
  relation.relname,
  runtime_role.role_name
)
FROM pg_catalog.pg_class AS relation
JOIN pg_catalog.pg_namespace AS namespace
  ON namespace.oid = relation.relnamespace
JOIN pg_catalog.pg_attribute AS attribute
  ON attribute.attrelid = relation.oid
CROSS JOIN (
  VALUES
    ('life_ustc_runtime'),
    ('life_ustc_auth_runtime'),
    ('life_ustc_maintenance_runtime'),
    ('life_ustc_function_owner'),
    ('life_ustc_importer')
) AS runtime_role(role_name)
WHERE namespace.nspname = 'public'
  AND relation.relkind IN ('r', 'p', 'v', 'm', 'f')
  AND attribute.attnum > 0
  AND NOT attribute.attisdropped
GROUP BY namespace.nspname, relation.relname, runtime_role.role_name
\gexec
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM life_ustc_auth_runtime;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM life_ustc_auth_runtime;

REVOKE ALL PRIVILEGES ON DATABASE :"database_name" FROM life_ustc_maintenance_runtime;
REVOKE ALL ON SCHEMA public FROM life_ustc_maintenance_runtime;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM life_ustc_maintenance_runtime;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM life_ustc_maintenance_runtime;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM life_ustc_maintenance_runtime;

REVOKE ALL PRIVILEGES ON DATABASE :"database_name" FROM life_ustc_function_owner;
REVOKE ALL ON SCHEMA public FROM life_ustc_function_owner;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM life_ustc_function_owner;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM life_ustc_function_owner;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM life_ustc_function_owner;

REVOKE ALL PRIVILEGES ON DATABASE :"database_name" FROM life_ustc_importer;
REVOKE ALL ON SCHEMA public FROM life_ustc_importer;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM life_ustc_importer;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM life_ustc_importer;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM life_ustc_importer;
GRANT CONNECT ON DATABASE :"database_name" TO life_ustc_importer;
GRANT USAGE ON SCHEMA public TO life_ustc_importer;
\ir importer-table-grants.sql

GRANT CONNECT ON DATABASE :"database_name" TO life_ustc_runtime;
GRANT USAGE ON SCHEMA public TO life_ustc_runtime;
\ir app-runtime-table-grants.sql

GRANT CONNECT ON DATABASE :"database_name" TO life_ustc_auth_runtime;
GRANT USAGE ON SCHEMA public TO life_ustc_auth_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  "Account",
  "Session",
  "VerificationToken",
  "Passkey",
  "OAuthClient",
  "DeviceCode",
  "OAuthRefreshToken",
  "OAuthAccessToken",
  "OAuthConsent",
  "OAuthGrantUsageDaily",
  "oauthResource",
  "oauthClientResource",
  "oauthClientAssertion"
TO life_ustc_auth_runtime;
REVOKE DELETE ON TABLE "User" FROM life_ustc_auth_runtime;
GRANT SELECT (
  "id",
  "email",
  "emailVerified",
  "name",
  "username",
  "image",
  "profilePictures",
  "isAdmin",
  "createdAt",
  "updatedAt"
) ON TABLE "User" TO life_ustc_auth_runtime;
GRANT INSERT (
  "id",
  "email",
  "emailVerified",
  "name",
  "image",
  "createdAt",
  "updatedAt"
) ON TABLE "User" TO life_ustc_auth_runtime;
GRANT UPDATE (
  "email",
  "emailVerified",
  "name",
  "username",
  "image",
  "updatedAt"
) ON TABLE "User" TO life_ustc_auth_runtime;
GRANT SELECT, INSERT ON TABLE "Jwks" TO life_ustc_auth_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "VerifiedEmail"
TO life_ustc_auth_runtime;
GRANT USAGE, SELECT ON SEQUENCE "VerifiedEmail_id_seq"
TO life_ustc_auth_runtime;
GRANT INSERT ON TABLE "AuditLog" TO life_ustc_auth_runtime;
GRANT INSERT ON TABLE "AccountActivityDeletionOutbox" TO life_ustc_auth_runtime;
DROP POLICY IF EXISTS "AccountActivityDeletionOutbox_auth_insert" ON "AccountActivityDeletionOutbox";
CREATE POLICY "AccountActivityDeletionOutbox_auth_insert" ON "AccountActivityDeletionOutbox"
  FOR INSERT TO life_ustc_auth_runtime WITH CHECK (true);

GRANT USAGE ON SCHEMA public TO life_ustc_function_owner;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."PublicationSourceCount" TO life_ustc_function_owner;
DROP POLICY IF EXISTS "PublicationSourceCount_write" ON public."PublicationSourceCount";
CREATE POLICY "PublicationSourceCount_write" ON public."PublicationSourceCount"
  FOR ALL TO life_ustc_function_owner USING (true) WITH CHECK (true);
ALTER FUNCTION public.update_publication_source_counts() OWNER TO life_ustc_function_owner;
GRANT SELECT ON TABLE
  "Upload",
  "UploadPending",
  "CommentAttachment",
  "Comment",
  "Homework",
  "OAuthClient",
  "UserSuspension",
  "User",
  "CommentReaction"
TO life_ustc_function_owner;
GRANT SELECT ("userId", "sectionId") ON "UserSectionSubscription"
TO life_ustc_function_owner;
GRANT UPDATE, DELETE ON TABLE "UploadPending"
TO life_ustc_function_owner;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "AuditLog"
TO life_ustc_function_owner;
GRANT SELECT, UPDATE, DELETE ON TABLE "OAuthGrantUsageDaily"
TO life_ustc_function_owner;
GRANT SELECT, UPDATE, DELETE ON TABLE
  "FeatureOperationEvent",
  "RuntimeIssueEvent"
TO life_ustc_function_owner;
GRANT SELECT, INSERT, UPDATE ("lastSeenAt"), DELETE ON TABLE "AccountActivity"
TO life_ustc_function_owner;
GRANT SELECT ("eventId", "source", "observedAt"), UPDATE ("eventId"), DELETE
ON TABLE "YoungEventObservation" TO life_ustc_function_owner;
GRANT SELECT, INSERT, UPDATE ON TABLE "PrometheusMetricsCache"
TO life_ustc_function_owner;
GRANT DELETE ON TABLE "User" TO life_ustc_function_owner;
GRANT SELECT, DELETE ON TABLE
  "Account",
  "VerifiedEmail",
  "Passkey",
  "OAuthAccessToken",
  "OAuthRefreshToken",
  "DeviceCode",
  "VerificationToken",
  "Session"
TO life_ustc_function_owner;
GRANT UPDATE ("id") ON TABLE "Comment" TO life_ustc_function_owner;
GRANT SELECT ("A", "B"), UPDATE ("A") ON TABLE "_SectionTeachers" TO life_ustc_function_owner;
GRANT UPDATE ("id") ON TABLE "User" TO life_ustc_function_owner;
GRANT UPDATE ("id") ON TABLE "OAuthAccessToken" TO life_ustc_function_owner;
GRANT UPDATE ("id") ON TABLE "OAuthRefreshToken" TO life_ustc_function_owner;
GRANT UPDATE ("id") ON TABLE "DeviceCode" TO life_ustc_function_owner;
GRANT UPDATE ("id") ON TABLE "VerificationToken" TO life_ustc_function_owner;
GRANT UPDATE ("id") ON TABLE "Session" TO life_ustc_function_owner;

ALTER FUNCTION public.cleanup_expired_auth_records(
  timestamp without time zone,
  integer
) OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.maintain_audit_log_retention(
  timestamp without time zone,
  integer
) OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.maintain_oauth_grant_usage_retention(
  timestamp without time zone,
  integer
) OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.maintain_observability_event_retention(
  timestamp without time zone,
  integer
) OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.purge_expired_young_event_observations()
  OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.delete_own_account(
  text,
  text,
  public."AuditChannel",
  text,
  text,
  text,
  text
) OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.remove_sign_in_method(text, text, text, jsonb)
  OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.find_downloadable_upload(text)
  OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.lock_comment_section_assignment(integer, integer)
  OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.lock_comment_reply_parent(text)
  OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.comment_attachment_summaries(text[])
  OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.get_public_profile_upload_stats(
  text,
  timestamp without time zone
) OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.get_public_profile_comment_contribution_days(
  text,
  timestamp without time zone
) OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.comment_reaction_summaries(text[])
  OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.comment_hidden_root_count(
  integer,
  integer,
  integer,
  text,
  integer,
  integer
) OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.claim_upload_pending_storage_cleanup(
  timestamp without time zone,
  integer,
  integer
) OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.finalize_upload_pending_storage_cleanup(text, text)
  OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.release_upload_pending_storage_cleanup(
  text,
  text,
  timestamp without time zone,
  integer
) OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.read_prometheus_metrics_snapshot()
  OWNER TO life_ustc_function_owner;
ALTER FUNCTION public.refresh_prometheus_activity_snapshot()
  OWNER TO life_ustc_function_owner;

DROP POLICY IF EXISTS "Upload_definer_read" ON "Upload";
CREATE POLICY "Upload_definer_read" ON "Upload"
  FOR SELECT
  TO life_ustc_function_owner
  USING (true);

DROP POLICY IF EXISTS "CommentReaction_definer_read" ON "CommentReaction";
ALTER POLICY "CommentReaction_summary_reader" ON "CommentReaction"
  TO life_ustc_function_owner;

DROP POLICY IF EXISTS "Comment_hidden_count_definer_read" ON "Comment";
ALTER POLICY "Comment_hidden_count_reader" ON "Comment"
  TO life_ustc_function_owner;

DROP POLICY IF EXISTS "UserSectionSubscription_profile_reader" ON "UserSectionSubscription";
DROP POLICY IF EXISTS "UserSectionSubscription_calendar_recipients" ON "UserSectionSubscription";
CREATE POLICY "UserSectionSubscription_calendar_recipients" ON "UserSectionSubscription"
  FOR SELECT
  TO life_ustc_function_owner
  USING (true);

DROP POLICY IF EXISTS "Comment_reply_parent_lock" ON "Comment";
CREATE POLICY "Comment_reply_parent_lock" ON "Comment"
  FOR UPDATE TO life_ustc_function_owner
  USING (current_setting('app.comment_reply_lock', true) = 'on')
  WITH CHECK (false);

DROP POLICY IF EXISTS "UploadPending_cleanup_worker" ON "UploadPending";
CREATE POLICY "UploadPending_cleanup_worker" ON "UploadPending"
  FOR ALL
  TO life_ustc_function_owner
  USING (true)
  WITH CHECK (true);

ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OAuthGrantUsageDaily" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "AuditLog_append_only" ON "AuditLog";
CREATE POLICY "AuditLog_append_only" ON "AuditLog"
  FOR INSERT TO PUBLIC WITH CHECK (true);
DROP POLICY IF EXISTS "AuditLog_importer_append" ON "AuditLog";
CREATE POLICY "AuditLog_importer_append" ON "AuditLog"
  AS RESTRICTIVE FOR INSERT TO life_ustc_importer
  WITH CHECK (
    "action" IN ('section_retire', 'section_reactivate')
    AND "targetType" = 'section'
    AND "targetId" IS NOT NULL
    AND "userId" IS NULL AND "subjectUserId" IS NULL
    AND "oauthClientId" IS NULL AND "oauthGrantId" IS NULL
    AND "sessionId" IS NULL AND "requestId" IS NULL
    AND "ipAddress" IS NULL AND "userAgent" IS NULL
    AND "outcome" = 'success' AND "channel" = 'web'
    AND "metadata" ->> 'source' = 'static-loader'
  );
DROP POLICY IF EXISTS "AuditLog_scoped_reader" ON "AuditLog";
CREATE POLICY "AuditLog_scoped_reader" ON "AuditLog"
  FOR SELECT TO PUBLIC
  USING (
    "subjectUserId" = NULLIF(current_setting('app.user_id', true), '')
    OR (
      "targetType" = 'homework'
      AND "action" IN ('homework_create', 'homework_update', 'homework_delete')
    )
    OR EXISTS (
      SELECT 1 FROM "User" AS app_user
      WHERE app_user."id" = NULLIF(current_setting('app.user_id', true), '')
        AND app_user."isAdmin" = true
    )
  );
DROP POLICY IF EXISTS "AuditLog_function_owner" ON "AuditLog";
CREATE POLICY "AuditLog_function_owner" ON "AuditLog"
  FOR ALL TO life_ustc_function_owner USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "OAuthGrantUsageDaily_scoped_reader"
  ON "OAuthGrantUsageDaily";
CREATE POLICY "OAuthGrantUsageDaily_scoped_reader"
  ON "OAuthGrantUsageDaily"
  FOR SELECT TO PUBLIC
  USING (
    "userId" = NULLIF(current_setting('app.user_id', true), '')
    OR EXISTS (
      SELECT 1 FROM "User" AS app_user
      WHERE app_user."id" = NULLIF(current_setting('app.user_id', true), '')
        AND app_user."isAdmin" = true
    )
  );
DROP POLICY IF EXISTS "OAuthGrantUsageDaily_auth_runtime"
  ON "OAuthGrantUsageDaily";
CREATE POLICY "OAuthGrantUsageDaily_auth_runtime"
  ON "OAuthGrantUsageDaily"
  FOR ALL TO life_ustc_auth_runtime USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "OAuthGrantUsageDaily_function_owner"
  ON "OAuthGrantUsageDaily";
CREATE POLICY "OAuthGrantUsageDaily_function_owner"
  ON "OAuthGrantUsageDaily"
  FOR ALL TO life_ustc_function_owner USING (true) WITH CHECK (true);

GRANT EXECUTE ON FUNCTION public.remove_sign_in_method(text, text, text, jsonb)
  TO life_ustc_auth_runtime;
GRANT EXECUTE ON FUNCTION
  public.campus_time_utc(date,integer),
  public.campus_reminder_lead(text),
  public.campus_reminder_candidates(timestamp),
  public.refresh_young_reminders(timestamp),
  public.begin_inbox_refresh(timestamp, boolean),
  public.visible_young_notifications(timestamp, boolean),
  public.publication_candidate(public."PublicationType", timestamp, text),
  public.publication_source_directory(),
  public.visible_publication_counts(),
  public.visible_publication_slice(public."PublicationType", text[], bigint, integer, bigint),
  public.record_young_notification_changes(jsonb),
  public.workspace_reminder_zone(text),
  public.next_workspace_reminder(integer,text,text,date,timestamp),
  public.workspace_cron_occurrence(jsonb,text,date,timestamp,timestamp),
  public.refresh_personal_reminders(timestamp),
  public.lock_comment_reply_parent(text),
  public.lock_comment_section_assignment(integer, integer),
  public.lock_bus_schedule_versions(),
  public.change_bus_schedule_version(integer, text),
  public.set_homework_completions(jsonb),
  public.change_todos(text, text[], boolean[]),
  public.delete_own_comments(text[]),
  public.read_todo_page(integer, bigint, boolean, public."TodoPriority", timestamp, timestamp, timestamp, timestamp),
  public.pending_section_homeworks(integer, public."SubscriptionKind", timestamptz),
  public.upcoming_section_exams(integer, timestamptz),
  public.read_workspace_agenda(timestamptz, timestamptz, integer),
  public.set_workspace_link_pin(text, boolean),
  public.change_section_subscriptions(integer[], boolean),
  public.read_own_upload_usage(timestamp, text),
  public.prune_own_upload_reservations(timestamp, text),
  public.reserve_upload(text, text, text, integer, bigint),
  public.change_user_suspension(text, text, text, text, timestamp),
  public.find_downloadable_upload(text),
  public.comment_attachment_summaries(text[]),
  public.get_public_profile_upload_stats(text, timestamp without time zone),
  public.comment_reaction_summaries(text[]),
  public.comment_hidden_root_count(integer, integer, integer, text, integer, integer),
  public.get_public_profile_comment_contribution_days(text, timestamp without time zone),
  public.claim_upload_pending_storage_cleanup(
    timestamp without time zone,
    integer,
    integer
  ),
  public.finalize_upload_pending_storage_cleanup(text, text),
  public.release_upload_pending_storage_cleanup(
    text,
    text,
    timestamp without time zone,
    integer
  )
TO life_ustc_runtime;

GRANT CONNECT ON DATABASE :"database_name" TO life_ustc_maintenance_runtime;
GRANT USAGE ON SCHEMA public TO life_ustc_maintenance_runtime;
GRANT SELECT ("expiresAt"), DELETE ON TABLE public."UserAssistant" TO life_ustc_maintenance_runtime;
DROP POLICY IF EXISTS "UserAssistant_due" ON public."UserAssistant";
DROP POLICY IF EXISTS "UserAssistant_cleanup" ON public."UserAssistant";
CREATE POLICY "UserAssistant_due" ON public."UserAssistant"
  FOR SELECT TO life_ustc_maintenance_runtime USING ("expiresAt" <= (statement_timestamp() AT TIME ZONE 'UTC'));
CREATE POLICY "UserAssistant_cleanup" ON public."UserAssistant"
  FOR DELETE TO life_ustc_maintenance_runtime USING ("expiresAt" <= (statement_timestamp() AT TIME ZONE 'UTC'));
GRANT SELECT, DELETE ON TABLE "AccountActivityDeletionOutbox" TO life_ustc_maintenance_runtime;
DROP POLICY IF EXISTS "AccountActivityDeletionOutbox_maintenance_select" ON "AccountActivityDeletionOutbox";
CREATE POLICY "AccountActivityDeletionOutbox_maintenance_select" ON "AccountActivityDeletionOutbox"
  FOR SELECT TO life_ustc_maintenance_runtime USING (true);
DROP POLICY IF EXISTS "AccountActivityDeletionOutbox_maintenance_delete" ON "AccountActivityDeletionOutbox";
CREATE POLICY "AccountActivityDeletionOutbox_maintenance_delete" ON "AccountActivityDeletionOutbox"
  FOR DELETE TO life_ustc_maintenance_runtime USING (true);
GRANT EXECUTE ON FUNCTION public.cleanup_expired_auth_records(
  timestamp without time zone,
  integer
) TO life_ustc_maintenance_runtime;
GRANT EXECUTE ON FUNCTION public.maintain_oauth_grant_usage_retention(
  timestamp without time zone,
  integer
) TO life_ustc_maintenance_runtime;
GRANT EXECUTE ON FUNCTION public.delete_own_account(
  text,
  text,
  public."AuditChannel",
  text,
  text,
  text,
  text
) TO life_ustc_auth_runtime;
GRANT EXECUTE ON FUNCTION public.maintain_audit_log_retention(
  timestamp without time zone,
  integer
) TO life_ustc_maintenance_runtime;
DROP POLICY IF EXISTS "FeatureOperationEvent_function_owner" ON "FeatureOperationEvent";
CREATE POLICY "FeatureOperationEvent_function_owner" ON "FeatureOperationEvent"
  FOR ALL TO life_ustc_function_owner USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "AccountActivity_function_owner" ON "AccountActivity";
CREATE POLICY "AccountActivity_function_owner" ON "AccountActivity"
  FOR ALL TO life_ustc_function_owner USING (true) WITH CHECK (true);
ALTER FUNCTION public.project_account_activity() OWNER TO life_ustc_function_owner;
DROP POLICY IF EXISTS "RuntimeIssueEvent_function_owner" ON "RuntimeIssueEvent";
CREATE POLICY "RuntimeIssueEvent_function_owner" ON "RuntimeIssueEvent"
  FOR ALL TO life_ustc_function_owner USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "YoungEventObservation_function_owner" ON "YoungEventObservation";
CREATE POLICY "YoungEventObservation_function_owner" ON "YoungEventObservation"
  FOR ALL TO life_ustc_function_owner USING (true) WITH CHECK (true);
ALTER TABLE "PrometheusMetricsCache" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PrometheusMetricsCache" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "PrometheusMetricsCache_function_owner"
  ON "PrometheusMetricsCache";
CREATE POLICY "PrometheusMetricsCache_function_owner"
  ON "PrometheusMetricsCache"
  FOR ALL TO life_ustc_function_owner USING (true) WITH CHECK (true);

GRANT EXECUTE ON FUNCTION public.maintain_observability_event_retention(
  timestamp without time zone,
  integer
) TO life_ustc_maintenance_runtime;
GRANT EXECUTE ON FUNCTION public.purge_expired_young_event_observations()
  TO life_ustc_maintenance_runtime;
GRANT EXECUTE ON FUNCTION public.refresh_prometheus_activity_snapshot()
  TO life_ustc_maintenance_runtime;
GRANT EXECUTE ON FUNCTION public.read_prometheus_metrics_snapshot()
  TO life_ustc_runtime;
GRANT EXECUTE ON FUNCTION public.claim_upload_pending_storage_cleanup(
  timestamp without time zone,
  integer,
  integer
),
  public.finalize_upload_pending_storage_cleanup(text, text),
  public.release_upload_pending_storage_cleanup(
    text,
    text,
    timestamp without time zone,
    integer
  )
TO life_ustc_maintenance_runtime;

GRANT SELECT, INSERT, UPDATE ON public."PrometheusCounter" TO life_ustc_function_owner;
DROP POLICY IF EXISTS "PrometheusCounter_function_owner" ON public."PrometheusCounter";
CREATE POLICY "PrometheusCounter_function_owner" ON public."PrometheusCounter" FOR ALL TO life_ustc_function_owner USING(true) WITH CHECK(true);
REVOKE ALL ON public."PrometheusCounter" FROM life_ustc_runtime,life_ustc_auth_runtime,life_ustc_maintenance_runtime;
GRANT SELECT, INSERT, UPDATE ON public."PrometheusCounterEpoch" TO life_ustc_function_owner;
DROP POLICY IF EXISTS "PrometheusCounterEpoch_function_owner" ON public."PrometheusCounterEpoch";
CREATE POLICY "PrometheusCounterEpoch_function_owner" ON public."PrometheusCounterEpoch" FOR ALL TO life_ustc_function_owner USING(true) WITH CHECK(true);
REVOKE ALL ON public."PrometheusCounterEpoch" FROM life_ustc_runtime,life_ustc_auth_runtime,life_ustc_maintenance_runtime;
ALTER FUNCTION public.count_prometheus_features() OWNER TO life_ustc_function_owner;
REVOKE ALL ON FUNCTION public.count_prometheus_features() FROM PUBLIC,life_ustc_runtime,life_ustc_auth_runtime,life_ustc_maintenance_runtime;
ALTER FUNCTION public.count_prometheus_runtime() OWNER TO life_ustc_function_owner;
REVOKE ALL ON FUNCTION public.count_prometheus_runtime() FROM PUBLIC,life_ustc_runtime,life_ustc_auth_runtime,life_ustc_maintenance_runtime;
ALTER FUNCTION public.count_prometheus_audit() OWNER TO life_ustc_function_owner;
REVOKE ALL ON FUNCTION public.count_prometheus_audit() FROM PUBLIC,life_ustc_runtime,life_ustc_auth_runtime,life_ustc_maintenance_runtime;
ALTER FUNCTION public.count_prometheus_oauth_insert() OWNER TO life_ustc_function_owner;
REVOKE ALL ON FUNCTION public.count_prometheus_oauth_insert() FROM PUBLIC,life_ustc_runtime,life_ustc_auth_runtime,life_ustc_maintenance_runtime;
ALTER FUNCTION public.count_prometheus_oauth_update() OWNER TO life_ustc_function_owner;
REVOKE ALL ON FUNCTION public.count_prometheus_oauth_update() FROM PUBLIC,life_ustc_runtime,life_ustc_auth_runtime,life_ustc_maintenance_runtime;
ALTER FUNCTION public.count_prometheus_registrations() OWNER TO life_ustc_function_owner;
REVOKE ALL ON FUNCTION public.count_prometheus_registrations() FROM PUBLIC,life_ustc_runtime,life_ustc_auth_runtime,life_ustc_maintenance_runtime;
ALTER FUNCTION public.count_prometheus_deletions() OWNER TO life_ustc_function_owner;
REVOKE ALL ON FUNCTION public.count_prometheus_deletions() FROM PUBLIC,life_ustc_runtime,life_ustc_auth_runtime,life_ustc_maintenance_runtime;

-- Grants to caller roles materialize the owner's default EXECUTE entry. Keep
-- the function owner as a pure SECURITY DEFINER identity with no explicit ACL.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public
FROM life_ustc_function_owner;

-- A cold or expired scrape can call the same refresh used by maintenance.
GRANT EXECUTE ON FUNCTION public.refresh_prometheus_activity_snapshot()
  TO life_ustc_function_owner;
-- Source count triggers use the same eligibility check as the directory.
GRANT EXECUTE ON FUNCTION public.publication_candidate(public."PublicationType", timestamp, text)
  TO life_ustc_function_owner;

GRANT SELECT ("userId") ON "UserYoungEventSubscription", "UserYoungOrganizerSubscription", "UserYoungSchoolOrganizerFavorite" TO life_ustc_function_owner;
DROP POLICY IF EXISTS "UserYoungEventSubscription_recipients" ON "UserYoungEventSubscription";
CREATE POLICY "UserYoungEventSubscription_recipients" ON "UserYoungEventSubscription" FOR SELECT TO life_ustc_function_owner USING (true);
DROP POLICY IF EXISTS "UserYoungOrganizerSubscription_recipients" ON "UserYoungOrganizerSubscription";
CREATE POLICY "UserYoungOrganizerSubscription_recipients" ON "UserYoungOrganizerSubscription" FOR SELECT TO life_ustc_function_owner USING (true);
DROP POLICY IF EXISTS "UserYoungSchoolOrganizerFavorite_recipients" ON "UserYoungSchoolOrganizerFavorite";
CREATE POLICY "UserYoungSchoolOrganizerFavorite_recipients" ON "UserYoungSchoolOrganizerFavorite" FOR SELECT TO life_ustc_function_owner USING (true);
ALTER FUNCTION public.list_young_notification_recipients(text, integer) OWNER TO life_ustc_function_owner;
GRANT EXECUTE ON FUNCTION public.list_young_notification_recipients(text, integer) TO life_ustc_maintenance_runtime;

REVOKE EXECUTE ON FUNCTION public.list_young_notification_recipients(text, integer) FROM life_ustc_function_owner;

ALTER FUNCTION public.favorite_usage() OWNER TO life_ustc_function_owner;
REVOKE ALL ON FUNCTION public.favorite_usage() FROM PUBLIC, life_ustc_runtime, life_ustc_auth_runtime;
GRANT EXECUTE ON FUNCTION public.favorite_usage() TO life_ustc_maintenance_runtime;
REVOKE EXECUTE ON FUNCTION public.favorite_usage() FROM life_ustc_function_owner;

GRANT SELECT ("userId", "courseJwId", "teacherId", "publicationId", "roomCode")
  ON public."SavedItem" TO life_ustc_function_owner;
GRANT SELECT ("id", "courseId") ON public."Section" TO life_ustc_function_owner;
GRANT SELECT ("id", "jwId") ON public."Course" TO life_ustc_function_owner;
GRANT SELECT ("youngId") ON public."UserYoungEventSubscription" TO life_ustc_function_owner;
GRANT SELECT ("organizerId") ON public."UserYoungOrganizerSubscription" TO life_ustc_function_owner;
GRANT SELECT ("sourceId") ON public."UserYoungSchoolOrganizerFavorite" TO life_ustc_function_owner;
DROP POLICY IF EXISTS "SavedItem_usage" ON public."SavedItem";
CREATE POLICY "SavedItem_usage" ON public."SavedItem"
  FOR SELECT TO life_ustc_function_owner USING (true);
ALTER FUNCTION public.favorite_object_usage() OWNER TO life_ustc_function_owner;
REVOKE ALL ON FUNCTION public.favorite_object_usage() FROM PUBLIC, life_ustc_runtime, life_ustc_auth_runtime;
GRANT EXECUTE ON FUNCTION public.favorite_object_usage() TO life_ustc_maintenance_runtime;
REVOKE EXECUTE ON FUNCTION public.favorite_object_usage() FROM life_ustc_function_owner;

ALTER FUNCTION public.list_section_calendar_subscribers(integer, text, integer) OWNER TO life_ustc_function_owner;
GRANT EXECUTE ON FUNCTION public.list_section_calendar_subscribers(integer, text, integer) TO life_ustc_maintenance_runtime;
REVOKE EXECUTE ON FUNCTION public.list_section_calendar_subscribers(integer, text, integer) FROM life_ustc_function_owner;

DROP POLICY IF EXISTS "WeatherReminder_recipients" ON public."WeatherReminder";
GRANT SELECT ("userId","dailyNextAt","rainNextAt") ON public."WeatherReminder" TO life_ustc_function_owner;
CREATE POLICY "WeatherReminder_recipients" ON public."WeatherReminder" FOR SELECT TO life_ustc_function_owner USING (true);
ALTER FUNCTION public.list_due_weather_recipients(text,integer,timestamp) OWNER TO life_ustc_function_owner;
REVOKE EXECUTE ON FUNCTION public.list_due_weather_recipients(text,integer,timestamp) FROM life_ustc_function_owner;
GRANT EXECUTE ON FUNCTION public.list_due_weather_recipients(text,integer,timestamp) TO life_ustc_maintenance_runtime;

DROP POLICY IF EXISTS "WorkspaceReminder_recipients" ON public."WorkspaceReminder";
DROP POLICY IF EXISTS "WorkspaceReminderOccurrence_recipients" ON public."WorkspaceReminderOccurrence";
GRANT EXECUTE ON FUNCTION public.campus_time_utc(date,integer), public.campus_reminder_lead(text)
  TO life_ustc_function_owner;
GRANT SELECT ("userId","nextAt") ON public."WorkspaceReminder" TO life_ustc_function_owner;
GRANT SELECT ("userId","createdAt") ON public."WorkspaceReminderOccurrence" TO life_ustc_function_owner;
CREATE POLICY "WorkspaceReminder_recipients" ON public."WorkspaceReminder" FOR SELECT TO life_ustc_function_owner USING (true);
CREATE POLICY "WorkspaceReminderOccurrence_recipients" ON public."WorkspaceReminderOccurrence" FOR SELECT TO life_ustc_function_owner USING (true);
ALTER FUNCTION public.list_due_reminder_recipients(text,integer,timestamp) OWNER TO life_ustc_function_owner;
REVOKE EXECUTE ON FUNCTION public.list_due_reminder_recipients(text,integer,timestamp) FROM life_ustc_function_owner;
GRANT EXECUTE ON FUNCTION public.list_due_reminder_recipients(text,integer,timestamp) TO life_ustc_maintenance_runtime;

DROP POLICY IF EXISTS "NotificationChange_delivered" ON public."NotificationChange";
DROP POLICY IF EXISTS "NotificationChange_prune" ON public."NotificationChange";
GRANT SELECT (topic, entity, revision), DELETE ON public."NotificationChange" TO life_ustc_function_owner;
CREATE POLICY "NotificationChange_delivered" ON public."NotificationChange" FOR SELECT TO life_ustc_function_owner USING (true);
CREATE POLICY "NotificationChange_prune" ON public."NotificationChange" FOR DELETE TO life_ustc_function_owner USING (true);
ALTER FUNCTION public.prune_workspace_notification_changes() OWNER TO life_ustc_function_owner;
REVOKE EXECUTE ON FUNCTION public.prune_workspace_notification_changes() FROM life_ustc_function_owner;
GRANT SELECT ("sectionId", date, "startTime") ON public."Schedule" TO life_ustc_function_owner;
GRANT SELECT ("sectionId", "examDate", "startTime") ON public."Exam" TO life_ustc_function_owner;
GRANT SELECT (topic, entity, revision) ON public."NotificationWatch" TO life_ustc_function_owner;
GRANT SELECT ("userId", topic, entity, revision) ON public."NotificationCursor" TO life_ustc_function_owner;
DROP POLICY IF EXISTS "NotificationCursor_recipients" ON public."NotificationCursor";
CREATE POLICY "NotificationCursor_recipients" ON public."NotificationCursor" FOR SELECT TO life_ustc_function_owner USING (true);
GRANT SELECT ("userId", completed, "dueAt") ON "Todo" TO life_ustc_function_owner;
DROP POLICY IF EXISTS "Todo_notification_recipients" ON "Todo";
CREATE POLICY "Todo_notification_recipients" ON "Todo" FOR SELECT TO life_ustc_function_owner USING (true);
ALTER FUNCTION public.list_workspace_notification_recipients(text, integer, timestamp) OWNER TO life_ustc_function_owner;
GRANT EXECUTE ON FUNCTION public.prune_workspace_notification_changes() TO life_ustc_maintenance_runtime;
GRANT EXECUTE ON FUNCTION public.list_workspace_notification_recipients(text, integer, timestamp) TO life_ustc_maintenance_runtime;
REVOKE EXECUTE ON FUNCTION public.list_workspace_notification_recipients(text, integer, timestamp) FROM life_ustc_function_owner;
