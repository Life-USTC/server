import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeActivityWindows } from "./merge-activity-windows";

type Entry = { date: number; id: string };
const compare = (a: Entry, b: Entry) => a.date - b.date;
const source = (...dates: number[]) =>
  dates.map((date, i) => ({ date, id: `activity-${i}` }));
const reader = (data: Entry[]) => async (offset: number, limit: number) =>
  data.slice(offset, offset + limit);

test("merge the two sources before slicing each page", async () => {
  for (const [left, right] of [
    [source(0, 2, 5, 7, 8, 12, 12), source(1, 5, 7, 8, 13, 14)],
    [source(0, 1, 4, 4), source(2, 2, 3, 4, 5)],
    [source(0, 1, 2), source(6)],
    [source(0, 1, 2), []],
    [[], source(6, 7, 8)],
    [[], []],
  ]) {
    const expected = [...left, ...right].sort(compare);
    for (let offset = 0; offset < expected.length + 3; offset++) {
      for (const limit of [1, 2, 5, 9]) {
        assert.deepEqual(
          await mergeActivityWindows(
            reader(left),
            reader(right),
            compare,
            offset,
            limit,
          ),
          expected.slice(offset, offset + limit),
        );
        assert.deepEqual(
          await mergeActivityWindows(
            reader(left),
            reader(right),
            compare,
            offset,
            limit,
            Math.min(offset, right.length),
          ),
          expected.slice(offset, offset + limit),
        );
      }
    }
  }
});

test("probing a deep page reads only small windows from each source", async () => {
  const left = source(...Array.from({ length: 10000 }, (_, i) => 2 * i));
  const right = source(...Array.from({ length: 10000 }, (_, i) => 2 * i + 1));
  const expected = [...left, ...right].sort(compare).slice(9900, 9931);
  const reads: number[] = [];
  function record(data: Entry[]) {
    return async (offset: number, limit: number) => {
      reads.push(limit);
      return reader(data)(offset, limit);
    };
  }
  const page = await mergeActivityWindows(
    record(left),
    record(right),
    compare,
    9900,
    31,
  );
  assert.deepEqual(page, expected);
  assert.ok(reads.slice(0, -2).every((limit) => limit <= 2));
  assert.ok(reads.length <= 32);
});
