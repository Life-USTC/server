import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "@/generated/prisma/client";
import { type Proposal, type Statement, verifyProposal } from "./analysis";
import { automaticProjection } from "./automatic-projection";

const imageId = "a".repeat(64);
const other = "b".repeat(64);
const source = { title: "春季研讨会", body: "", imageIds: [imageId] };
const reading = {
  imageId,
  kind: "activity" as const,
  subject: "星际空间中的星云结构",
  when: "2027年3月9日下午3:20",
  place: "科学馆105",
};
const item: Statement = {
  kind: "activity",
  change: "announcement",
  imageId,
  related: null,
  youngId: null,
  title: reading.subject,
  start: "2027-03-09T15:20",
  end: null,
  evidence: "2027年3月9日 15:20 科学馆105",
  locations: [reading.place, "未核实的教室"],
  audiences: ["特邀嘉宾"],
  tags: ["讲座"],
  action: "请携校园卡",
};
const draft: Proposal = {
  summary: "推测的摘要",
  tags: [],
  highlights: [item.evidence],
  items: [item],
  imageIds: [imageId],
  intent: "announcement",
  posterReadings: [reading],
};
function project(changes: Partial<Proposal> = {}, article = source) {
  return automaticProjection(
    { $queryRaw: async () => [] } as unknown as Prisma.TransactionClient,
    article,
    { ...draft, ...changes },
    "rev",
  );
}
test("an isolated corroborated poster keeps its image but does not contribute unsupported fields", async () => {
  const { items, highlights, summary, skipped } = await project();
  assert.equal(items.length, 1);
  assert.deepEqual(skipped, []);
  assert.equal(items[0].imageId, imageId);
  assert.equal(items[0].title, reading.subject);
  assert.deepEqual(items[0].locations, [reading.place]);
  assert.deepEqual(items[0].audiences, []);
  assert.equal(items[0].action, null);
  assert.deepEqual(highlights, []);
  assert.equal(summary, "");
});
test("unregistered, unprocessed, contradictory, duplicate and unconfirmed images cannot back an item", async () => {
  const negative: Partial<Proposal>[] = [
    { imageIds: [other] },
    { posterReadings: undefined },
    { posterReadings: [reading, reading] },
    { items: [{ ...item, change: "cancelled" }] },
    { items: [{ ...item, evidence: "2027年3月9日 09:20 科学馆105" }] },
    { items: [{ ...item, evidence: "2027年3月9日 15:20" }] },
    { intent: "report" },
    ...[
      { imageId: other },
      { kind: "deadline" as const },
      { when: "2027年3月9日 15:00" },
      { place: "科学馆1050" },
    ].map((changes) => ({ posterReadings: [{ ...reading, ...changes }] })),
  ];
  for (const changes of negative)
    assert.deepEqual((await project(changes)).items, []);
  assert.deepEqual(
    (await project({}, { ...source, imageIds: [other] })).items,
    [],
  );
  assert.deepEqual(
    (await project({}, { ...source, title: "2027年3月8日研讨会" })).items,
    [],
  );
});
test("same room and clock do not merge two subjects, different headlines can describe a single poster session", async () => {
  const first = (await project()).items[0];
  const second = (
    await project({}, { ...source, title: "本月学术交流系列讲座" })
  ).items[0];
  const title = "南半球夜空的观测和探索";
  const concurrent = (
    await project({
      items: [{ ...item, title }],
      posterReadings: [{ ...reading, subject: title }],
    })
  ).items[0];
  assert.equal(first.occurrence, second.occurrence);
  assert.notEqual(first.occurrence, concurrent.occurrence);
});
test("the article model cannot self-issue a poster verification receipt", () => {
  const { imageIds, ...value } = draft;
  assert.throws(
    () =>
      verifyProposal(value, {
        imageIds,
        body: "",
        events: new Set(),
        related: new Map(),
        tools: ["search_activities"],
      }),
    /unrecognized_keys/,
  );
});
test("recover a precise slot only when both readings support it", async () => {
  const dates = {
    items: [{ ...item, start: "2027-03-09", end: "2027-03-09" }],
  };
  const { items } = await project(dates);
  assert.ok(items[0].startsAt instanceof Date);
  assert.equal(items[0].startsAt.toISOString(), "2027-03-09T07:20:00.000Z");
  assert.equal(items[0].endsAt, null);
  assert.deepEqual(
    (
      await project({
        ...dates,
        posterReadings: [{ ...reading, when: "2027年3月9日" }],
      })
    ).items,
    [],
  );
});

test("a corroborating poster cannot erase an explicit condition in the article", async () => {
  const evidence = "2027年3月9日 15:20 科学馆105 仅限社员，请提前登记";
  const text = {
    ...item,
    imageId: null,
    evidence,
    audiences: ["社员"],
    action: "请提前登记",
  };
  for (const entries of [
    [item, text],
    [text, item],
  ]) {
    const { items } = await project(
      { items: entries },
      { ...source, title: item.title, body: evidence },
    );
    assert.equal(items.length, 1);
    assert.deepEqual(items[0].audiences, ["社员"]);
    assert.equal(items[0].action, "请提前登记");
    assert.equal(items[0].evidence, evidence);
  }
});

test("a roundup heading and matching venue do not validate a contradictory topic", async () => {
  const unconfirmed = { ...reading, subject: "旧城改造的历史与现状" };
  assert.deepEqual(
    (await project({ posterReadings: [unconfirmed] })).items,
    [],
  );
  const result = await project(
    {
      items: [item, { ...item, imageId: other }],
      imageIds: [imageId, other],
      posterReadings: [reading, { ...unconfirmed, imageId: other }],
    },
    { ...source, imageIds: [imageId, other] },
  );
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].imageId, imageId);
});

test("replayed poster links need a visible tool receipt and a verified current session", async () => {
  const [published] = (await project()).items;
  const related = published.occurrence;
  const prior = {
    ...published,
    title: `研讨会 · ${reading.subject}`,
    sourceId: "first",
  };
  const catalog = {
    $queryRaw: async (query: { strings?: string[] }) =>
      query.strings?.join("").includes('AS "sourceId"') ? [prior] : [],
  } as unknown as Prisma.TransactionClient;
  const claim = {
    ...item,
    start: "2027-03-09",
    related,
    linkEvidence: {
      subject: reading.subject,
      when: reading.when,
      unique: true,
    },
  };
  const submit = (eventChoices: string[]) =>
    automaticProjection(
      catalog,
      source,
      { ...draft, items: [claim], eventChoices },
      "other",
    );
  assert.deepEqual((await submit([])).items, []);
  const { items } = await submit([`notice-${related}`]);
  assert.equal(items.length, 1);
  assert.equal(items[0].occurrence, related);
  assert.equal(items[0].imageId, imageId);
  assert.deepEqual(items[0].startsAt, published.startsAt);
});
