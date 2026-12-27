import assert from "node:assert/strict";
import { test } from "node:test";
import type { Brief } from "../lib/timeline";
import type { CampusData } from "./campus";
import {
  checkedAction,
  conversation,
  type Turn,
  transcript,
} from "./conversation";
import { createMeter } from "./meter";

const data: CampusData = {
  article: async () => ({
    title: "报名",
    body: "请去教务系统",
    revisionId: "rev",
    publishedAt: null,
  }),
  activities: async () => [],
  news: async () => [{ id: "p1", title: "报名" }],
};
const personal = {
  calendar: async () => [],
  todos: async () => [
    {
      title: "续借图书",
      url: "/workspace/todos#todo=hidden",
      notes: "secret",
      id: "owner-id",
    },
  ],
};
const first: Turn = {
  question: "如何报名？",
  answer: "登录教务系统",
  sources: [{ href: "/news/p1", label: "报名" }],
  at: 1,
  proposal: null,
  outcome: null,
  target: null,
};
const find = { name: "search_news", args: { query: "报名" } };
const todos = { name: "my_todos", args: {} };
const result = { answer: "登录教务系统", sources: ["p1"], proposal: null };
type Call = { name: string; args: Record<string, unknown> };
type Input = Parameters<typeof conversation>[0];
function ask(responses: (Call[] | object)[], extra: Partial<Input> = {}) {
  const bodies: string[] = [];
  const meter = createMeter();
  meter.steps = [];
  const transport = async (_: unknown, init?: RequestInit) => {
    bodies.push(String(init?.body));
    const reply = responses.shift();
    assert.ok(reply);
    const tools = Array.isArray(reply);
    const message = tools
      ? {
          content: null,
          tool_calls: reply.map((c, i) => ({
            type: "function",
            id: `call-${i}`,
            function: { name: c.name, arguments: JSON.stringify(c.args) },
          })),
        }
      : { content: JSON.stringify(reply) };
    return Response.json({
      choices: [{ message, finish_reason: tools ? "tool_calls" : "stop" }],
      usage: { prompt_tokens: 12, completion_tokens: 4 },
    });
  };
  const value = conversation({
    key: "fake",
    signal: new AbortController().signal,
    guard: async () => {},
    meter,
    history: [],
    question: "在哪里？",
    locale: "zh-cn",
    data,
    transport: transport as typeof fetch,
    ...extra,
  });
  return { value, bodies, meter };
}

test("a follow-up rechecks the last article, refreshes changes and sends only four turns", async () => {
  const brief: Brief = {
    summary: "原报名通知",
    tags: [],
    intent: "opportunity",
    revisionId: "rev",
    highlights: [],
    items: [
      {
        occurrence: "slot",
        publicationId: "p2",
        title: "暂停报名",
        kind: "deadline",
        state: "cancelled",
        change: "cancelled",
        source: "教务处",
        startsAt: null,
        endsAt: null,
        startDay: false,
        endDay: false,
        locations: [],
        audiences: [],
        tags: [],
        action: null,
        evidence: "暂停",
        imageId: null,
        publishedAt: null,
        youngId: null,
      },
    ],
  };
  const q = ask([{ ...result, answer: "已暂停", sources: ["p2"] }], {
    history: [
      { ...first, question: "oldest" },
      first,
      first,
      first,
      { ...first, sources: [{ href: "/notices/p1", label: "报名" }] },
    ],
    data: { ...data, briefs: async () => new Map([["p1", brief]]) },
  });
  assert.deepEqual((await q.value).sources, [
    { href: "/news/p2", label: "暂停报名" },
  ]);
  assert.deepEqual(q.meter.trace, ["read_news"]);
  assert.deepEqual(
    q.meter.steps?.map((step) => step.name),
    ["read_news", q.meter.model],
  );
  assert.match(q.bodies[0], /请去教务系统/);
  assert.match(q.bodies[0], /cancelled/);
  assert.doesNotMatch(q.bodies[0], /oldest/);
  await assert.rejects(
    ask([result], {
      history: [first],
      data: { ...data, article: async () => null },
    }).value,
    /unknown citation/,
  );
  await assert.rejects(
    ask([[find], { ...result, sources: ["https://other.invalid"] }]).value,
    /unknown citation/,
  );
});

test("parallel public reads share a hard budget, including the follow-up refresh", async () => {
  const q = ask([[find, find], [find, find], [find, find], result], {
    history: [first],
  });
  await q.value;
  assert.equal(q.bodies.length, 4);
  const end = JSON.parse(q.bodies[3]);
  assert.equal(end.tools, undefined);
  assert.equal(end.response_format.type, "json_object");
  assert.match(q.bodies[3], /tool_limit/);
  assert.equal(q.meter.trace.length, 6);
  assert.equal(q.meter.usage.input, 48);
});

test("private replies use current tool receipts, including an empty calendar", async () => {
  const q = ask(
    [[todos], { ...result, sources: ["mine-1-0"], answer: "续借图书" }],
    { personal },
  );
  const turn = await q.value;
  assert.equal(turn.sources[0].href, "/workspace/todos#todo=hidden");
  assert.match(q.bodies[1], /续借图书/);
  assert.doesNotMatch(q.bodies[1], /hidden|secret|owner-id/);
  const empty = await ask(
    [
      [{ name: "my_calendar", args: { date: "2027-01-01", days: 1 } }],
      { answer: "当天没有日程", sources: [], proposal: null },
    ],
    { personal },
  ).value;
  assert.match(empty.sources[0].href, /calendarDay=2027-01-01/);
  assert.equal(empty.answer, "当天没有日程");
  const unsupported = await ask([
    { answer: "看似可信的答案", sources: [], proposal: null },
  ]).value;
  assert.doesNotMatch(unsupported.answer, /看似可信/);
});
test("private tools require opt-in and a live session before every read and send", async () => {
  const denied = ask([[todos]]);
  await assert.rejects(denied.value, /unavailable tool/);
  assert.doesNotMatch(denied.bodies[0], /my_todos/);
  for (const when of [1, 2, 3]) {
    let checks = 0;
    let reads = 0;
    const q = ask([[todos], result], {
      personal: {
        ...personal,
        todos: async () => {
          reads++;
          return [];
        },
      },
      guard: async () => {
        if (++checks === when) throw Error("erased");
      },
    });
    await assert.rejects(q.value, /erased/);
    assert.equal(reads, when === 3 ? 1 : 0);
    assert.equal(q.bodies.length, when === 1 ? 0 : 1);
  }
});
test("only the server can record an outcome, and proposals have strict payloads", async () => {
  const body = {
    answer: "确认订阅",
    proposal: { type: "keyword", keyword: "东区" },
    sources: [],
    outcome: "saved",
    target: { href: "https://other.invalid" },
  };
  await assert.rejects(ask([body]).value, /private mode/);
  const value = await ask([body], { personal }).value;
  assert.deepEqual(value.proposal, { type: "keyword", keyword: "东校区" });
  assert.equal(value.outcome, "pending");
  assert.match(value.answer, /确认后才会保存/);
  assert.equal(value.target, null);
  assert.throws(() =>
    transcript.parse([
      { ...value, target: { label: "link", href: "https://other.invalid" } },
    ]),
  );
  assert.throws(() =>
    checkedAction({ ...body.proposal, userId: "other" }, new Date()),
  );
  const now = new Date("2027-01-01T00:00:00Z");
  const todo = (due: string | null) =>
    checkedAction({ type: "todo", title: "阅读", due }, now);
  for (const due of [
    "2027-01-01T08:00",
    "2027-01-01T07:59",
    "2027-02-30T09:00",
    "2027-02-01",
    "2027-02-01 12:00",
  ])
    assert.throws(() => todo(due));
  assert.equal(todo("2027-01-01T08:01").type, "todo");
  assert.equal(todo(null).type, "todo");
});
