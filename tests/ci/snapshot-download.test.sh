#!/usr/bin/env bash
set -euo pipefail
directory=$(mktemp -d)
trap 'rm -rf "$directory"' EXIT
export FIXTURE="$directory"
export PATH="$directory:$PATH"
export DATABASE_URL=test
cat > "$directory/bun" <<'SH'
#!/bin/sh
if [ -n "${STATIC_SNAPSHOT_PATH:-}" ]; then
  cp "$STATIC_SNAPSHOT_PATH" "$FIXTURE/result"
else
  printf '%s' "$*" > "$FIXTURE/result"
fi
SH
chmod +x "$directory/bun"
STATIC_SNAPSHOT_MANIFEST_URL=https://example.test/manifest.json sh scripts/load-static-sqlite.sh
test "$(cat "$directory/result")" = 'run static:load:manifest'
printf 'SQLite format 3\0fixture' > "$directory/raw"
gzip -c "$directory/raw" > "$directory/gzip"
cat > "$directory/curl" <<'SH'
#!/bin/sh
while [ "$1" != --output ]; do shift; done
case "$3" in
  *.gz)
    if [ "$HTTP_STATUS" != 200 ]; then echo "$HTTP_STATUS"; exit 22; fi
    cp "$FIXTURE/gzip" "$2" ;;
  *) cp "$FIXTURE/raw" "$2" ;;
esac
echo 200
SH
chmod +x "$directory/curl"
export HTTP_STATUS=200
sh scripts/load-static-sqlite.sh
cmp "$directory/result" "$directory/raw"
HTTP_STATUS=404 sh scripts/load-static-sqlite.sh
cmp "$directory/result" "$directory/raw"
STATIC_SNAPSHOT_PATH="$directory/raw" sh scripts/load-static-sqlite.sh
cmp "$directory/result" "$directory/raw"
if HTTP_STATUS=503 sh scripts/load-static-sqlite.sh; then
  echo 'Accepted HTTP 503' >&2; exit 1
fi
if HTTP_STATUS=404 STATIC_SNAPSHOT_URL=https://example.test/override.gz sh scripts/load-static-sqlite.sh; then
  echo 'Accepted a missing explicit snapshot URL' >&2; exit 1
fi
