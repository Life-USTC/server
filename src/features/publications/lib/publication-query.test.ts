import assert from "node:assert/strict";
import { test } from "node:test";
import {
  asksForShuttleTimetable,
  publicationQuery,
  subscriptionSubject,
} from "./publication-query";

test("subscription suggestions prefer explicit names and keep unfamiliar phrases", () => {
  for (const [query, expected] of [
    ["有没有面向本科生的国家奖学金申请通知", "国家奖学金"],
    ["高新校区的科技活动周邀请函", "科技活动周"],
    ["高新校区的无人机讲座预告", "无人机讲座"],
    ["本科生有哪些奖学金可以申请", "奖学金"],
    ["高新园区班车", "校车"],
    ["东区哪里要停水", "停水"],
    ["最近哪里可以找实习", "实习"],
    ["数字人文实践小组", "数字人文实践小组"],
  ]) {
    assert.equal(
      subscriptionSubject(query, publicationQuery(query)),
      expected,
      query,
    );
  }
});

test("future dates remain in retrieval while suggestions can use the subject", () => {
  for (const [query, expected] of [
    ["明天高新校区的校车几点发车？", "校车"],
    ["下周的高新校区的科技活动周邀请函？", "科技活动周"],
  ]) {
    const intent = publicationQuery(query);
    assert.equal(subscriptionSubject(query, intent), expected);
    assert.equal(asksForShuttleTimetable(query, intent), expected === "校车");
    assert.equal(intent?.text, query.slice(0, -1));
  }
});

test("ambiguous, excluded or unsupported subjects do not prefill a subscription", () => {
  for (const query of [
    "教学楼在哪里？",
    "校车和选课",
    "下周排除 研究生 的 选课通知",
    "不含 校车",
    "下周不要图书馆的讲座预告",
    "除了本科生的奖学金有哪些",
    "通知",
    "https://example.test/校车",
    "校车%",
  ]) {
    assert.equal(
      subscriptionSubject(query, publicationQuery(query)),
      undefined,
      query,
    );
  }
});
