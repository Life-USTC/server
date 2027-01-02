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

const noEvents = {
  $queryRaw: async () => [],
} as unknown as Prisma.TransactionClient;

test("recognize a republished notice activity only with independent date and topic evidence", async () => {
  const previous = {
    occurrence: "a".repeat(64),
    title: "新生交流会",
    startsAt: new Date("2027-01-10T02:00:00Z"),
    endsAt: null,
    startDay: false,
    endDay: false,
    sourceId: "publisher",
    locations: ["学生活动中心"],
    change: "announcement",
  };
  const announcement = "2027年1月10日 10:00 新生活动中心举行新生交流会。";
  const activity: Statement = {
    ...item,
    title: previous.title,
    kind: "activity",
    related: previous.occurrence,
    start: "2027-01-10T10:00:00+08:00",
    end: null,
    evidence: announcement,
    locations: [],
    linkEvidence: {
      subject: previous.title,
      when: "2027年1月10日 10:00",
      unique: true,
    },
  };
  const article = {
    title: previous.title,
    body: announcement,
    sourceId: "another-publisher",
  };
  function catalog(competing: boolean) {
    let query = 0;
    return {
      $queryRaw: async () => (query++ === 0 || competing ? [previous] : []),
    } as unknown as Prisma.TransactionClient;
  }
  const result = await automaticProjection(
    catalog(false),
    article,
    { ...draft, items: [activity] },
    "second",
  );
  assert.equal(result.items[0]?.occurrence, previous.occurrence);
  assert.equal(result.items[0]?.youngId ?? null, null);
  assert.equal(
    (
      await automaticProjection(
        catalog(true),
        article,
        { ...draft, items: [activity] },
        "second",
      )
    ).items.length,
    0,
  );

  const cancellation = "原定 2027年1月10日 10:00 的新生交流会取消举办。";
  const proposal = {
    ...draft,
    items: [
      {
        ...activity,
        change: "cancelled" as const,
        start: null,
        evidence: cancellation,
      },
    ],
  };
  const rejected = await automaticProjection(
    catalog(false),
    { ...article, body: cancellation },
    proposal,
    "third",
  );
  assert.deepEqual(rejected.skipped, [
    { position: 0, reason: "unverified_change" },
  ]);
  const accepted = await automaticProjection(
    catalog(false),
    { ...article, body: cancellation, sourceId: "publisher" },
    proposal,
    "third",
  );
  assert.equal(accepted.items[0]?.occurrence, previous.occurrence);
  assert.equal(accepted.items[0]?.change, "cancelled");
  assert.deepEqual(accepted.items[0]?.startsAt, previous.startsAt);
});

test("keep one verified slot when a notice describes multiple participation modes", async () => {
  const timing = "2027年1月6日 15:00–16:00";
  const place = "读者服务中心";
  const publicQuote = `${timing}在${place}举行。`;
  const restrictedQuote = `${timing}在${place}举行。特邀嘉宾提前登记。`;
  const otherQuote = `${timing}在${place}举行。志愿服务队请签到。`;
  const source = {
    title: "校园见面会",
    body: [publicQuote, restrictedQuote, otherQuote].join("\n"),
  };
  const publicSlot: Statement = {
    ...item,
    title: source.title,
    kind: "activity",
    start: "2027-01-06T15:00:00+08:00",
    end: "2027-01-06T16:00:00+08:00",
    locations: [place],
    audiences: [],
    action: null,
    evidence: publicQuote,
  };
  const restrictedSlot = {
    ...publicSlot,
    audiences: ["特邀嘉宾"],
    action: "特邀嘉宾提前登记",
    evidence: restrictedQuote,
  };
  const run = (items: Statement[]) =>
    automaticProjection(noEvents, source, { ...draft, items }, "revision");
  const merged = await run([restrictedSlot, publicSlot]);
  assert.deepEqual(merged.skipped, []);
  assert.equal(merged.items.length, 1);
  assert.deepEqual(merged.items[0].audiences, []);
  assert.equal(merged.items[0].action, null);
  assert.equal(merged.items[0].evidence, publicQuote);
  const separate = await run([
    restrictedSlot,
    { ...publicSlot, audiences: ["志愿服务队"], evidence: otherQuote },
  ]);
  assert.equal(separate.items.length, 2);
  for (const difference of [
    { locations: [] },
    { title: "特邀嘉宾" },
    { end: null },
  ]) {
    const distinct = await run([
      restrictedSlot,
      { ...publicSlot, ...difference },
    ]);
    assert.equal(distinct.items.length, 2);
  }
});

function catalog(events: { youngId: string; startAt: Date | null }[]) {
  return {
    youngEvent: { findMany: async () => events },
    $queryRaw: async () => [],
  } as unknown as Prisma.TransactionClient;
}

test("keep the model's lead, item title and time across wrapped lines in a roundup", async () => {
  const evidence =
    "2026年1月7日（周三）\n下午16:00-17:30\n地点\n东校区理化大楼 东三报告厅";
  const article = {
    title: "本周讲座合集",
    body: `数学分析\n期末复习讲座\n${evidence}`,
  };
  const talk: Statement = {
    ...item,
    kind: "activity",
    participation: "event",
    title: "数学分析期末复习讲座",
    locations: ["东校区理化大楼东三报告厅"],
    audiences: [],
    action: null,
    evidence,
    start: "2026-01-07T16:00",
    end: "2026-01-07T17:30",
  };
  const summary = "周三下午的数学分析讲座将帮助同学们复习期末内容。";
  const result = await automaticProjection(
    noEvents,
    article,
    {
      ...draft,
      summary,
      tags: ["数学分析", "复习", "复习"],
      highlights: ["数学分析", "未出现在正文"],
      items: [talk, { ...item, evidence: "不存在的引文" }],
    },
    "rev",
  );
  assert.equal(result.summary, summary);
  assert.deepEqual(result.highlights, ["数学分析"]);
  assert.deepEqual(result.tags, ["数学分析", "复习"]);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].title, talk.title);
  assert.deepEqual(result.items[0].locations, talk.locations);
  assert.deepEqual(result.items[0].startsAt, new Date("2026-01-07T08:00Z"));
  assert.deepEqual(result.items[0].endsAt, new Date("2026-01-07T09:30Z"));
  assert.deepEqual(result.skipped, [
    { position: 1, reason: "unsupported_source" },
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

test("participation belongs to a session, not its publication or deadline", async () => {
  const quotation = "2027年5月3日10:00在学术交流中心举行体验课。";
  const deadline = "请在2027年4月30日前提交申请。";
  const article = { title: "来访安排", body: quotation + deadline };
  const activity: Statement = {
    ...item,
    kind: "activity",
    change: "announcement",
    title: article.title,
    locations: ["学术交流中心"],
    evidence: quotation,
    start: "2027-05-03T10:00",
    end: null,
  };
  for (const participation of [
    "procedure",
    "uncertain",
    null,
    "event",
  ] as const) {
    const result = await automaticProjection(
      noEvents,
      article,
      {
        ...draft,
        items: [
          { ...activity, participation },
          {
            ...item,
            kind: "deadline",
            evidence: deadline,
            start: null,
            end: "2027-04-30",
          },
        ],
      },
      "rev",
    );
    assert.deepEqual(
      result.items.map((i) => i.kind),
      participation === "event" ? ["activity", "deadline"] : ["deadline"],
    );
    assert.deepEqual(
      result.skipped,
      participation === "event" ? [] : [{ position: 0, reason: "notice_only" }],
    );
  }
});

test("a title slot needs a matching venue in the full text, with no conflicting date", async () => {
  const title = "2027年4月12日19:00 春季室内乐";
  const body = "地点在艺术中心剧院";
  const event: Statement = {
    ...item,
    participation: "event",
    kind: "activity",
    title,
    locations: ["艺术中心剧院"],
    start: "2027-04-12T19:00",
    end: null,
    evidence: `${title}\n${body}`,
  };
  const submit = (text: string) =>
    automaticProjection(
      noEvents,
      { title, body: text },
      { ...draft, items: [{ ...event, evidence: `${title}\n${text}` }] },
      "rev",
    );
  assert.equal((await submit(body)).items.length, 1);
  assert.equal((await submit("")).items.length, 0);
  assert.equal((await submit("仅线上举行")).items.length, 0);
  assert.equal((await submit(`${body}，改为4月13日`)).items.length, 0);
});
