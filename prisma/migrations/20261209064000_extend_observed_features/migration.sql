-- The new bounded vocabulary contains every existing value. Install it
-- without scanning under the exclusive lock, then validate separately.
BEGIN;
ALTER TABLE public."FeatureOperationEvent"
  DROP CONSTRAINT "FeatureOperationEvent_feature_check",
  ADD CONSTRAINT "FeatureOperationEvent_feature_check" CHECK ("feature" IN (
    'account.activity',
    'catalog.search',
    'catalog.course',
    'catalog.section',
    'catalog.teacher',
    'workspace.overview',
    'workspace.subscription',
    'workspace.homework',
    'community.section-homework'
  )) NOT VALID;
COMMIT;

ALTER TABLE public."FeatureOperationEvent"
  VALIDATE CONSTRAINT "FeatureOperationEvent_feature_check";
