import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "@/generated/prisma/client";
import type { Proposal, Statement } from "./analysis";
import { automaticProjection } from "./automatic-projection";

const outage = {
  title: "教学楼检修期间暂停开放",
  body: "影响范围：教学楼东侧。\n时间：12月5日 8:00—17:00。\n请从西侧入口通行。",
  publishedAt: new Date("2026-12-04T01:30:00Z"),
};

const item: Statement = {
  kind: "service_change",
  change: "announcement",
  related: null,
  title: "教学楼东侧暂停开放",
  start: "2026-12-05T08:00:00+08:00",
  end: "2026-12-05T17:00:00+08:00",
  locations: ["中区教学楼东侧", "学生宿舍"],
  audiences: ["全体学生"],
  tags: ["教学楼"],
  action: "提前走西侧绕行",
  evidence: "影响范围：教学楼东侧。",
  imageId: null,
  youngId: null,
};

const draft: Proposal = {
  intent: "announcement",
  summary: "影响范围：教学楼东侧。",
  tags: ["教学楼", "猜测"],
  highlights: ["教学楼东侧", "未出现在原文"],
  items: [item],
  imageIds: [],
};

const noEvents = {} as Prisma.TransactionClient;

function catalog(events: { youngId: string; startAt: Date | null }[]) {
  return {
    youngEvent: { findMany: async () => events },
    $queryRaw: async () => [],
  } as unknown as Prisma.TransactionClient;
}

test("publish only a schedule and scope corroborated by the original", async () => {
  const { summary, tags, highlights, items, skipped } =
    await automaticProjection(noEvents, outage, draft, "revision");
  assert.equal(summary, draft.summary || "");
  assert.deepEqual(tags, ["教学楼"]);
  assert.deepEqual(highlights, ["教学楼东侧"]);
  assert.deepEqual(skipped, []);
  assert.equal(items.length, 1);
  const [published] = items;
  assert.equal(published.revisionId, "revision");
  assert.equal(published.title, outage.title);
  assert.equal(
    published.startsAt?.toString(),
    new Date("2026-12-05T00:00:00Z").toString(),
  );
  assert.equal(
    published.endsAt?.toString(),
    new Date("2026-12-05T09:00:00Z").toString(),
  );
  assert.deepEqual(published.locations, ["教学楼东侧"]);
  assert.deepEqual(published.audiences, []);
  assert.equal(published.action, null);
});

test("do not join dates and clocks from separate time slots", async () => {
  const source = {
    ...outage,
    body: "教学楼东侧：12月5日10:00—17:00。教学楼西侧：12月6日8:00—17:00。",
  };
  const projection = await automaticProjection(
    noEvents,
    source,
    { ...draft, items: [{ ...item, evidence: source.body }] },
    "revision",
  );
  assert.deepEqual(projection.items, []);
  assert.deepEqual(projection.skipped, [
    { position: 0, reason: "conflicting_schedule" },
  ]);
});

test("an interval cannot skip the end of the first published time slot", async () => {
  const source = {
    ...outage,
    body: "教学楼东侧：12月5日8:00—11:00。教学楼西侧：12月5日14:00—17:00。",
  };
  const projection = await automaticProjection(
    noEvents,
    source,
    { ...draft, items: [{ ...item, evidence: source.body }] },
    "revision",
  );
  assert.deepEqual(projection.items, []);
  assert.deepEqual(projection.skipped, [
    { position: 0, reason: "conflicting_schedule" },
  ]);
});

test("two adjacent events are independent even if their dates are ordered", async () => {
  const source = {
    ...outage,
    body: "12月7日 10:00有培训，12月8日 17:00有讲座。",
  };
  const projection = await automaticProjection(
    noEvents,
    source,
    {
      ...draft,
      items: [
        {
          ...item,
          kind: "activity",
          evidence: source.body,
          start: "2026-12-07T10:00",
          end: "2026-12-08T17:00",
        },
      ],
    },
    "revision",
  );
  assert.deepEqual(projection.items, []);
  assert.deepEqual(projection.skipped, [
    { position: 0, reason: "conflicting_schedule" },
  ]);
});

test("paired date labels can ground an application window across lines", async () => {
  const window = {
    ...outage,
    body: "申请开放时间：2026年12月17日\n申请截止时间：2027年3月1日",
  };
  const deadline: Statement = {
    ...item,
    kind: "deadline",
    evidence: window.body,
    start: "2026-12-17",
    end: "2027-03-01",
  };
  const actual = await automaticProjection(
    noEvents,
    window,
    { ...draft, items: [deadline] },
    "revision",
  );
  assert.equal(actual.items.length, 1);
  assert.deepEqual(actual.skipped, []);
  const mixed = {
    ...window,
    body: window.body.replace("申请截止", "报到截止"),
  };
  const unrelated = await automaticProjection(
    noEvents,
    mixed,
    { ...draft, items: [{ ...deadline, evidence: mixed.body }] },
    "revision",
  );
  assert.deepEqual(unrelated.items, []);
  assert.deepEqual(unrelated.skipped, [
    { position: 0, reason: "conflicting_schedule" },
  ]);
});

test("keep both ends of a quoted overnight schedule", async () => {
  const source = {
    ...outage,
    body: "教学楼东侧：12月5日22:30——12月6日04:00。",
  };
  const result = await automaticProjection(
    noEvents,
    source,
    {
      ...draft,
      items: [
        {
          ...item,
          evidence: source.body,
          start: "2026-12-05T22:30",
          end: "2026-12-06T04:00",
        },
      ],
    },
    "revision",
  );
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.skipped, []);
});

test("preserve day precision for a span with an implied month around New Year", async () => {
  const source = {
    title: "2027年假期开放安排",
    body: "1月1日（星期五）至3日（星期日）调整开放时间。",
    publishedAt: new Date("2026-12-27T01:30:00Z"),
  };
  const result = await automaticProjection(
    noEvents,
    source,
    {
      ...draft,
      items: [
        {
          ...item,
          evidence: source.body,
          start: "2027-01-01",
          end: "2027-01-03",
        },
      ],
    },
    "revision",
  );
  assert.deepEqual(result.skipped, []);
  assert.equal(result.items[0].endDay, true);
  assert.deepEqual(result.items[0].endsAt, new Date("2027-01-03T16:00:00Z"));
});

test("leave dates unsupported by the quote unprojected while keeping the brief", async () => {
  const result = await automaticProjection(
    noEvents,
    outage,
    { ...draft, items: [{ ...item, start: "2027-12-05T08:00", end: null }] },
    "revision",
  );
  assert.equal(result.summary, draft.summary);
  assert.deepEqual(result.items, []);
  assert.deepEqual(result.skipped, [
    { position: 0, reason: "conflicting_schedule" },
  ]);
});

test("skip unverified event candidates, duplicates and unsupported sources", async () => {
  const result = await automaticProjection(
    catalog([]),
    outage,
    {
      ...draft,
      eventChoices: ["candidate"],
      items: [
        { ...item, kind: "activity" },
        { ...item, imageId: "registered-poster" },
        item,
        { ...item },
      ],
    },
    "revision",
  );
  assert.deepEqual(result.items, []);
  assert.deepEqual(result.skipped, [
    { position: 0, reason: "ambiguous_event" },
    { position: 1, reason: "unsupported_source" },
    { position: 2, reason: "duplicate_occurrence" },
    { position: 3, reason: "duplicate_occurrence" },
  ]);
});

test("a linked event does not block a separate activity on the next Shanghai day", async () => {
  const linkedEvidence = "2027年1月7日23:30举办实验室夜游。";
  const nextEvidence = "2027年1月8日00:30举办校园观星。";
  const source = {
    title: "实验室夜游与校园观星",
    body: linkedEvidence + nextEvidence,
  };
  const session = {
    youngId: "lab-tour",
    name: "实验室夜游",
    startAt: new Date("2027-01-07T15:30:00Z"),
    endAt: null,
    location: null,
    organizer: null,
  };
  const result = await automaticProjection(
    catalog([session]),
    source,
    {
      ...draft,
      eventChoices: [session.youngId],
      items: [
        {
          ...item,
          kind: "activity",
          evidence: linkedEvidence,
          start: "2027-01-07T23:30",
          end: null,
          youngId: session.youngId,
          linkEvidence: {
            subject: session.name,
            when: "2027年1月7日23:30",
            unique: true,
          },
        },
        {
          ...item,
          kind: "activity",
          title: "校园观星",
          evidence: nextEvidence,
          start: "2027-01-08T00:30",
          end: null,
        },
      ],
    },
    "revision",
  );
  assert.deepEqual(result.skipped, []);
  assert.deepEqual(
    result.items.map(({ title, youngId }) => [title, youngId]),
    [
      ["实验室夜游", session.youngId],
      ["校园观星", undefined],
    ],
  );
});

test("a candidate on any announced day or at an unknown time stays ambiguous", async () => {
  const source = {
    ...outage,
    body: "2026年12月5日至2026年12月6日开展校园艺术展。",
  };
  const choices: Proposal = {
    ...draft,
    eventChoices: ["candidate"],
    items: [
      {
        ...item,
        kind: "activity",
        start: "2026-12-05",
        end: "2026-12-06",
        evidence: source.body,
      },
    ],
  };
  for (const startAt of [new Date("2026-12-06T15:30:00Z"), null]) {
    const result = await automaticProjection(
      catalog([{ youngId: "candidate", startAt }]),
      source,
      choices,
      "revision",
    );
    assert.deepEqual(result.items, []);
    assert.deepEqual(result.skipped, [
      { position: 0, reason: "ambiguous_event" },
    ]);
  }
  const followingDay = await automaticProjection(
    catalog([
      { youngId: "candidate", startAt: new Date("2026-12-06T16:00:00Z") },
    ]),
    source,
    choices,
    "revision",
  );
  assert.equal(followingDay.items.length, 1);
  assert.deepEqual(followingDay.skipped, []);
});

test("a selected catalog ID can never become an unlinked fallback", async () => {
  const result = await automaticProjection(
    noEvents,
    outage,
    { ...draft, items: [{ ...item, kind: "activity", youngId: "unverified" }] },
    "revision",
  );
  assert.deepEqual(result.items, []);
  assert.deepEqual(result.skipped, [
    { position: 0, reason: "ambiguous_event" },
  ]);
});

test("a recap may have an extractive summary without creating a timeline item", async () => {
  const result = await automaticProjection(
    noEvents,
    outage,
    { ...draft, intent: "report" },
    "revision",
  );
  assert.equal(result.summary, draft.summary);
  assert.deepEqual(result.items, []);
  assert.deepEqual(result.skipped, [
    { position: 0, reason: "unsupported_source" },
  ]);
});

test("future dates remain available as text for unverified corrections", async () => {
  const update = {
    ...outage,
    body: "原计划12月5日8:00开放，具体安排另行通知。",
  };
  const result = await automaticProjection(
    noEvents,
    update,
    {
      ...draft,
      intent: "change",
      summary: update.body,
      items: [
        {
          ...item,
          change: "cancelled",
          related: "prior",
          evidence: update.body,
        },
      ],
    },
    "revision",
  );
  assert.equal(result.summary, update.body);
  assert.deepEqual(result.items, []);
  assert.deepEqual(result.skipped, [
    { position: 0, reason: "unverified_change" },
  ]);
});
