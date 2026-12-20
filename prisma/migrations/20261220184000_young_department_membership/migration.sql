-- Look up historical department memberships before checking for a replacement unit.
CREATE INDEX CONCURRENTLY "YoungEvent_departmentId_id_idx"
  ON "YoungEvent" ("departmentId", id) WHERE "departmentId" IS NOT NULL;
