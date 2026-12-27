import assert from "node:assert/strict";
import { test } from "node:test";
import { type LessonRow, lessonRows } from "./lesson-schema";

test("map lessons keep the compact response with an optional English name", () => {
  const base: LessonRow = [
    "3A103",
    "08:00",
    "09:35",
    "大学物理",
    "01",
    23,
    1,
    "3A103",
  ];
  const translated: LessonRow = [...base];
  translated[8] = "University Physics";
  const unnamed: LessonRow = [...base];
  unnamed[0] = null;
  unnamed[7] = null;
  const response = [base, translated, unnamed];
  assert.deepEqual(
    lessonRows.parse(JSON.parse(JSON.stringify(response))),
    response,
  );
  assert.equal(
    lessonRows.safeParse([[...base.slice(0, 5), "23", 1, "3A103"]]).success,
    false,
  );
});
