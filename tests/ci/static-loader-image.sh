#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?Disposable owner connection required}"
: "${IMPORTER_DATABASE_URL:?Restricted importer connection required}"
image=${STATIC_LOADER_IMAGE:-life-ustc-static-loader:check}
directory=$(mktemp -d)
trap 'rm -rf "$directory"' EXIT
bun tests/fixtures/static-loader-snapshot.ts "$directory/fixture.sqlite"
docker run --rm --network host \
  -v "$directory:/tmp/static-loader-report:Z" \
  -v "$directory/fixture.sqlite:/tmp/static-loader-fixture.sqlite:ro,Z" \
  -e DATABASE_URL -e STATIC_SNAPSHOT_PATH=/tmp/static-loader-fixture.sqlite \
  -e STATIC_LOADER_DRY_RUN=true \
  -e STATIC_LOADER_STATS_FILE=/tmp/static-loader-report/owner.json \
  "$image"
jq -e '
  .mode == "dry-run" and .outcome == "rolled-back" and
  .databaseRecordCounts == null and .snapshot.schemaVersion == "6" and
  (.snapshot.sha256 | test("^[a-f0-9]{64}$")) and
  .reconciliation.sectionPresence.status == "applied" and
  (.reconciliation.sectionPresence.missingSectionCount | type == "number") and
  ([.plannedRecordCounts | .semesters, .courses, .sections, .teachers,
    .scheduleGroups, .schedules, .exams, .rooms, .buildings, .campuses] | all(. == 1))
' "$directory/owner.json"
psql "$DATABASE_URL" -X --quiet --single-transaction \
  --file=tests/integration/fixtures/rls-runtime-bootstrap.sql
test "$(psql "$IMPORTER_DATABASE_URL" -XqAt --set=ON_ERROR_STOP=1 --command='SELECT current_user')" = life_ustc_importer
DATABASE_URL="$IMPORTER_DATABASE_URL" docker run --rm --network host \
  -v "$directory:/tmp/static-loader-report:Z" \
  -v "$directory/fixture.sqlite:/tmp/static-loader-fixture.sqlite:ro,Z" \
  -e DATABASE_URL -e STATIC_SNAPSHOT_PATH=/tmp/static-loader-fixture.sqlite \
  -e STATIC_LOADER_DRY_RUN=true \
  -e STATIC_LOADER_STATS_FILE=/tmp/static-loader-report/importer.json \
  --entrypoint scripts/load-static-sqlite.sh "$image"
jq -e --slurpfile owner "$directory/owner.json" '
  .mode == "dry-run" and .outcome == "rolled-back" and
  .plannedRecordCounts == $owner[0].plannedRecordCounts and
  .reconciliation == $owner[0].reconciliation
' "$directory/importer.json"
test "$(psql "$DATABASE_URL" -XqAt --set=ON_ERROR_STOP=1 --command='
  SELECT (SELECT COUNT(*) FROM "Course") + (SELECT COUNT(*) FROM "Section")
    + (SELECT COUNT(*) FROM "Teacher") + (SELECT COUNT(*) FROM "TeacherAssignment")
    + (SELECT COUNT(*) FROM "RoomType") + (SELECT COUNT(*) FROM "Schedule")
    + (SELECT COUNT(*) FROM "Exam") + (SELECT COUNT(*) FROM "StaticImportState");')" = 0
