-- The importer can record section lifecycle events, but cannot act as an account.
BEGIN;
SET LOCAL ROLE life_ustc_importer;
INSERT INTO "AuditLog" (id, action, "targetType", "targetId", metadata)
VALUES ('upgrade-import', 'section_retire', 'section', '9902001', '{"source":"static-loader"}');

DO $$
BEGIN
  IF has_column_privilege(current_user, '"AuditLog"', 'userId', 'INSERT') THEN
    RAISE EXCEPTION 'Importer can set an audit actor';
  END IF;
  BEGIN
    INSERT INTO "AuditLog" (id, action, "targetType", "targetId", metadata)
    VALUES ('upgrade-invalid', 'account_sign_in', 'section', '9902001', '{"source":"static-loader"}');
    RAISE EXCEPTION 'Importer can write an unrelated audit action';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;
ROLLBACK;
