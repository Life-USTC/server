import assert from "node:assert/strict";
import { test } from "node:test";
import { toDateTimeFromHHmm } from "./date-time-from-hhmm";

test("schedule clocks use the Shanghai date across midnight and historical DST", () => {
  const midnight = new Date("2026-12-31T16:00:00Z");
  assert.equal(
    toDateTimeFromHHmm(midnight, 5)?.toISOString(),
    "2026-12-31T16:05:00.000Z",
  );
  assert.equal(
    toDateTimeFromHHmm(new Date(midnight.getTime() - 1), 2359)?.toISOString(),
    "2026-12-31T15:59:00.000Z",
  );
  assert.equal(
    toDateTimeFromHHmm(new Date("1990-07-01"), 930)?.toISOString(),
    "1990-07-01T00:30:00.000Z",
  );
  assert.equal(toDateTimeFromHHmm(midnight, 1260), null);
  assert.equal(toDateTimeFromHHmm(midnight, null), null);
});
