import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "@/generated/prisma/client";
import { type Proposal, type Statement, verifyProposal } from "./analysis";
import { automaticItems, verifiedSession } from "./automatic-links";

const session = {
  youngId: "concert",
  name: "星河音乐会",
  startAt: new Date("2027-01-07T11:00:00Z"),
  endAt: new Date("2027-01-07T13:00:00Z"),
  location: "西区礼堂",
  organizer: "学生合唱团",
};
const crew = {
  ...session,
  youngId: "crew",
  name: "星河音乐会场务招募",
  startAt: new Date("2027-01-07T07:00:00Z"),
};
const article = {
  title: "星河音乐会预告",
  body: "学生合唱团将于2027年1月7日19:00在西区礼堂举办星河音乐会。",
};
const item: Statement = {
  kind: "activity",
  change: "announcement",
  related: null,
  title: "合唱团演出预告",
  start: "2027-01-07T19:00",
  end: null,
  locations: ["模型猜测的地点"],
  audiences: ["无需审核的观众"],
  tags: ["合唱团", "无依据的关键词"],
  action: "无需报名",
  evidence: article.body,
  imageId: null,
  youngId: session.youngId,
  linkEvidence: {
    subject: "星河音乐会",
    when: "2027年1月7日19:00",
    unique: true,
  },
};
const draft: Proposal = {
  intent: "announcement",
  summary: "学生合唱团将在西区礼堂举办星河音乐会。",
  tags: [],
  highlights: [article.body],
  items: [item],
  imageIds: [],
};

test("a roundup and a catalog may place the program name and organizer in different orders", () => {
  const body =
    "学生合唱团「童样」新年音乐会，2027年1月7日19:00在西区礼堂举行。";
  const concert = { ...session, name: "“童样”校学生合唱团新年音乐会" };
  for (const subject of ["「童样」新年音乐会", "2027新年音乐会"]) {
    assert.equal(
      verifiedSession(
        {
          ...item,
          evidence: body,
          linkEvidence: { subject, when: "2027年1月7日19:00", unique: true },
        },
        { title: "校园活动合集", body },
        [concert, crew],
      ),
      concert,
    );
  }
});

test("an exact start and distinct purpose identify the announced session", () => {
  assert.equal(verifiedSession(item, article, [session, crew]), session);
  const duplicate = { ...session, youngId: "other" };
  assert.equal(verifiedSession(item, article, [session, duplicate]), undefined);
  const sameSlot = { ...crew, startAt: session.startAt };
  assert.equal(verifiedSession(item, article, [session, sameSlot]), undefined);
});

test("date-only notices distinguish a described event from a related role, but not two showings", () => {
  const dayNotice = {
    ...article,
    body: article.body.replace("19:00", ""),
  };
  const dateOnly = {
    ...item,
    evidence: dayNotice.body,
    start: "2027-01-07",
    linkEvidence: {
      subject: "星河音乐会",
      when: "2027年1月7日",
      unique: true,
    },
  };
  assert.equal(verifiedSession(dateOnly, dayNotice, [session, crew]), session);
  assert.equal(
    verifiedSession({ ...dateOnly, youngId: crew.youngId }, dayNotice, [
      session,
      crew,
    ]),
    undefined,
  );
  const matinee = { ...crew, name: session.name };
  assert.equal(
    verifiedSession(dateOnly, dayNotice, [session, matinee]),
    undefined,
  );
});

test("model dates and times cannot contradict or add precision to the source", () => {
  const dayNotice = {
    ...article,
    body: article.body.replace("2027年1月7日19:00", "1月7日"),
  };
  const dayDraft: Statement = {
    ...item,
    evidence: dayNotice.body,
    start: "2027-01-07",
    linkEvidence: {
      subject: "星河音乐会",
      when: "1月7日",
      unique: true,
    },
  };
  assert.equal(verifiedSession(dayDraft, dayNotice, [session]), session);
  const earlier = { ...session, startAt: new Date("2027-01-06T11:00:00Z") };
  assert.equal(
    verifiedSession({ ...dayDraft, start: "2027-01-06" }, dayNotice, [earlier]),
    undefined,
  );
  const matinee = { ...crew, name: session.name };
  assert.equal(
    verifiedSession({ ...dayDraft, start: "2027-01-07T19:00" }, dayNotice, [
      session,
      matinee,
    ]),
    undefined,
  );
});

test("numeric dates constrain the day and relative dates need independent support", () => {
  function match(when: string, heading: string) {
    const body = `${heading}将于${when}举办星河音乐会`;
    return verifiedSession(
      {
        ...item,
        start: "2027-01-07",
        evidence: body,
        linkEvidence: { subject: "星河音乐会", when, unique: true },
      },
      { title: article.title, body },
      [session],
    );
  }
  assert.equal(match("2027.01.07", "主办方"), session);
  assert.equal(match("2027/1/8", "2027 学生合唱团"), undefined);
  assert.equal(match("下周四", "学生合唱团"), undefined);
  assert.equal(match("下周四", "2027 主办方"), undefined);
  assert.equal(match("欢迎参加", "2027 学生合唱团"), undefined);
  assert.equal(match("07\nJanuary", "2027 学生合唱团"), session);
  assert.equal(match("06\nJanuary", "2027 学生合唱团"), undefined);
});

test("mismatched dates, missing source evidence and unresolved changes stay in review", () => {
  const proof = {
    subject: "星河音乐会",
    when: "2027年1月7日19:00",
    unique: true,
  };
  for (const patch of [
    { linkEvidence: { ...proof, unique: false } },
    { linkEvidence: { ...proof, when: "2027年1月8日19:00" } },
    { linkEvidence: { ...proof, subject: "无关演出" } },
    { evidence: "凭证不存在" },
    { start: "2027-01-08T19:00" },
    { start: "2027-01-07T21:00" },
    { end: "2027-01-07T20:30" },
    { change: "cancelled", related: "young:concert" },
    { imageId: "a".repeat(64) },
  ] satisfies Partial<Statement>[]) {
    assert.equal(
      verifiedSession({ ...item, ...patch }, article, [session]),
      undefined,
    );
  }
});

test("a trusted catalog supplies public activity facts and earlier changes require review", async () => {
  function catalog(changes: { occurrence: string; change: string }[] = []) {
    return {
      youngEvent: { findMany: async () => [session, crew] },
      $queryRaw: async () => changes,
    } as unknown as Prisma.TransactionClient;
  }
  assert.deepEqual(await automaticItems(catalog(), article, draft), [
    {
      position: 0,
      occurrence: "young:concert",
      kind: "activity",
      change: "announcement",
      youngId: "concert",
      title: "星河音乐会",
      startsAt: session.startAt,
      endsAt: session.endAt,
      locations: ["西区礼堂"],
      evidence: article.body,
      audiences: [],
      tags: ["合唱团"],
    },
  ]);
  assert.deepEqual(
    await automaticItems(
      catalog([{ occurrence: "young:concert", change: "cancelled" }]),
      article,
      draft,
    ),
    [],
  );
  assert.deepEqual(
    await automaticItems(catalog(), article, {
      ...draft,
      items: [item, { ...item }],
    }),
    [],
  );
});

test("the model cannot mark its own links as automatically published", () => {
  const { imageIds, ...modelOutput } = draft;
  const source = {
    body: article.body,
    imageIds,
    tools: ["search_activities"],
    events: new Set([session.youngId]),
    related: new Map<string, string>(),
  };
  assert.throws(
    () =>
      verifyProposal(
        { ...modelOutput, automaticLinks: [session.youngId] },
        source,
      ),
    /unrecognized_keys/,
  );
  const result = verifyProposal(
    {
      ...modelOutput,
      items: [{ ...item, linkEvidence: { unique: true } }],
    },
    source,
  );
  assert.equal(result.items[0].linkEvidence, null);
  assert.ok(!("automaticLinks" in result));
});

test("a catalog match needs an event time rather than a deadline with the same digits", () => {
  const when = "2027年1月7日 晚上7:00";
  const statement = {
    ...item,
    evidence: when,
    linkEvidence: { subject: session.name, when, unique: true },
  };
  assert.equal(
    verifiedSession(statement, { ...article, body: `${when} 举行` }, [session]),
    session,
  );
  assert.equal(
    verifiedSession(statement, { ...article, body: `${when} 前完成` }, [
      session,
    ]),
    undefined,
  );
  assert.equal(
    verifiedSession(statement, { ...article, body: `截止时间：${when}` }, [
      session,
    ]),
    undefined,
  );
});
