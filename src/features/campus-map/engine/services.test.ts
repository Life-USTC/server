import assert from "node:assert/strict";
import { test } from "node:test";
import schedule from "./services";

test("published service periods contain a pair of civil times", () => {
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/;
  for (const [id, record] of Object.entries(schedule.records)) {
    for (const row of Array.isArray(record) ? record : [record]) {
      for (const period of row.periods ?? []) {
        assert.equal(period.length, 2, id);
        assert.match(period[0], time, id);
        assert.match(period[1], time, id);
      }
    }
  }
});

test("shuttle, feeder and access paths use finite coordinate pairs", () => {
  const paths = [
    ...Object.values(schedule.shuttlePaths).map((path) => path.points),
    ...Object.values(schedule.pathExceptions).flatMap((overrides) =>
      Object.values(overrides).map((path) => path.points),
    ),
    ...Object.values(schedule.feeders).map((route) => route.path.points),
    ...Object.values(schedule.accessPaths),
  ];
  for (const points of paths) {
    for (const point of points) {
      assert.equal(point.length, 2);
      assert.ok(point.every(Number.isFinite));
    }
  }
});

test("stop references preserve positional metadata", () => {
  const refs = [
    ...Object.values(schedule.stopInfo).flatMap((entries) =>
      Object.values(entries),
    ),
    ...Object.values(schedule.directionStops),
  ];
  for (const tuple of refs) {
    const [label, featureId, detail, source, route] = tuple;
    assert.ok(tuple.length >= 3 && tuple.length <= 5);
    assert.equal(typeof label, "string");
    assert.ok(featureId === null || typeof featureId === "string");
    assert.equal(typeof detail, "string");
    if (tuple.length >= 4)
      assert.ok(typeof source === "string" || Number.isFinite(source));
    if (tuple.length === 5) assert.equal(typeof route, "string");
  }
});
