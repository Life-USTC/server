import assert from "node:assert/strict";
import { test } from "node:test";
import { activityTasks } from "./activity-tasks";

const activity = {
  kind: "activity",
  title: "冬夜音乐会",
  occurrence: "a",
  change: "announcement",
  startsAt: new Date("2027-01-09"),
  endsAt: null,
  startDay: false,
  endDay: false,
  evidence: "",
};
const signup = {
  ...activity,
  kind: "deadline",
  title: "音乐会报名截止",
  occurrence: "b",
  endsAt: new Date("2027-01-07"),
};
test("registration belongs to the concert but an independent application does not", () => {
  const scholarship = { ...signup, title: "国家奖学金申请", occurrence: "c" };
  assert.deepEqual(activityTasks([activity, signup, scholarship], activity), [
    signup,
  ]);
  assert.deepEqual(activityTasks([activity, scholarship], activity), []);
});
test("shared and expired registration evidence cannot pick an unrelated session", () => {
  const other = { ...activity, title: "夏日音乐会", occurrence: "d" };
  assert.deepEqual(activityTasks([activity, other, signup], activity), []);
  const named = { ...signup, title: "冬夜音乐会报名" };
  assert.deepEqual(activityTasks([activity, other, named], other), []);
  assert.deepEqual(activityTasks([activity, other, named], activity), [named]);
  assert.deepEqual(
    activityTasks(
      [activity, { ...signup, endsAt: new Date("2027-01-12") }],
      activity,
    ),
    [],
  );
});
