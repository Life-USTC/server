BEGIN;

SET LOCAL lock_timeout = '5s';

-- Freeze legacy analytics while retaining historical rows and their existing
-- foreign-key cleanup. Only the named analytics triggers are disabled.
ALTER TABLE public."FeatureOperationEvent"
  DISABLE TRIGGER count_prometheus_features,
  DISABLE TRIGGER project_account_activity;

ALTER TABLE public."RuntimeIssueEvent"
  DISABLE TRIGGER count_prometheus_runtime;

ALTER TABLE public."AuditLog"
  DISABLE TRIGGER count_prometheus_audit;

ALTER TABLE public."OAuthGrantUsageDaily"
  DISABLE TRIGGER count_prometheus_oauth_insert,
  DISABLE TRIGGER count_prometheus_oauth_update;

ALTER TABLE public."User"
  DISABLE TRIGGER count_prometheus_registrations,
  DISABLE TRIGGER count_prometheus_deletions;

COMMIT;
