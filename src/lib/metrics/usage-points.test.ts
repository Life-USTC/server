import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { accountReachPoint } from "./usage-points";

test("reach separates accounts and rotates at Shanghai month boundaries", () => {
  const secret = randomBytes(32).toString("hex");
  const account = randomUUID();
  const midnight = Date.parse("2026-12-31T16:00:00.000Z");
  const before = accountReachPoint(secret, "active", account, midnight - 1);
  const previous = accountReachPoint(
    secret,
    "registered",
    account,
    midnight - 7 * 86400000,
  );
  const after = accountReachPoint(secret, "active", account, midnight);
  assert.deepEqual(before.indexes, previous.indexes);
  assert.notDeepEqual(before.indexes, after.indexes);
  assert.notDeepEqual(
    before.indexes,
    accountReachPoint(secret, "active", randomUUID(), midnight - 1).indexes,
  );
  assert.notDeepEqual(
    before.indexes,
    accountReachPoint(
      randomBytes(32).toString("hex"),
      "active",
      account,
      midnight - 1,
    ).indexes,
  );
  assert.match(before.indexes[0], /^reach:[0-9a-f]{32}$/);
  assert.deepEqual(before, {
    indexes: [before.indexes[0]],
    blobs: ["account_reach_v1", "active"],
    doubles: [midnight / 1000 - 1],
  });
  assert(!JSON.stringify(before).includes(account));
  assert(!JSON.stringify(before).includes(secret));
});
