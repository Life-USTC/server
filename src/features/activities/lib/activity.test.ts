import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activityHref,
  activityOccurrence,
  entryActivityId,
  noticeActivityId,
} from "./activity";
import { activityDetailPath } from "./open-detail";

test("A session with several articles keeps the same catalog destination", () => {
  for (const occurrence of ["young:session", "another-statement"]) {
    assert.equal(
      entryActivityId({ occurrence, youngId: "session" }),
      "session",
    );
  }
  assert.equal(
    entryActivityId({ occurrence: "young:withdrawn", youngId: null }),
    null,
  );
  assert.equal(activityOccurrence("session"), null);
});

test("Standalone IDs round-trip without accepting other session keys", () => {
  const key = "a".repeat(64);
  const id = noticeActivityId(key);
  assert.equal(entryActivityId({ occurrence: key, youngId: null }), id);
  assert.equal(activityOccurrence(id), key);
  for (const other of ["", `${key}0`, "young:123", "../private"]) {
    assert.equal(activityOccurrence(noticeActivityId(other)), null);
  }
});

test("Only direct activity links open a dialog", () => {
  for (const id of ["session", "notice-abc"]) {
    const path = activityHref(id);
    assert.equal(activityDetailPath(path), path);
  }
  for (const href of [
    "/activities",
    "/activities/calendar",
    "/activities/organizers",
    "/activities/session?from=other",
    "/activities/session#details",
    "/notices/abc",
    "https://example.org/activities/session",
  ]) {
    assert.equal(activityDetailPath(href), null);
  }
});
