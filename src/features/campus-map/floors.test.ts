import assert from "node:assert/strict";
import { test } from "node:test";
import { buildingFloors } from "./floors";

test("building plans reject malformed JSON data and retry without caching it", async (t) => {
  const outline = [
    [0, 0],
    [5, 0],
    [0, 5],
  ];
  const plan = {
    "1": {
      outline,
      holes: [],
      extra: [],
      rooms: { A101: { ring: outline, center: [1, 1] } },
    },
  };
  let requestCount = 0;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      ++requestCount === 1 ? { "1": { ...plan["1"], holes: null } } : plan,
    ),
  );

  const first = buildingFloors("test-building");
  assert.equal(buildingFloors("test-building"), first);
  await assert.rejects(first, /holes/);
  const retry = buildingFloors("test-building");
  assert.deepEqual(await retry, plan);
  assert.equal(buildingFloors("test-building"), retry);
  assert.equal(requestCount, 2);
});
