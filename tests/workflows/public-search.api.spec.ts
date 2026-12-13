import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("news search ranks public matches and follows revisions and withdrawals", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const id = randomUUID();
  const host = "search-workflow.example";
  const source = {
    id: `search-${id}`,
    name: "Search workflow",
    allowedHosts: [host],
  };
  const batches = "/api/ingestion/publications/batches";
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const batch = {
    protocolVersion: "1",
    producerVersion: "playwright",
    clientRunId: id,
    sources: [source],
  };
  const observedAt = "2026-11-01T12:00:00Z";
  const items = [
    { title: "2027 保研", publishedAt: "2026-10-01" },
    { title: "推荐免试 2027 年入学说明", publishedAt: "2026-10-02" },
    { title: "2027 年入学", summary: "推免材料", publishedAt: "2026-10-03" },
    {
      title: "2027 年入学",
      rawMetadata: { internal: "推荐免试" },
      publishedAt: "2026-10-04",
    },
    { title: "2027 保研 非公开", publishedAt: "2026-10-05" },
    { title: "AI Agent 讲座", publishedAt: "2026-11-01" },
    { title: "Air quality", publishedAt: "2026-11-02" },
  ].map((item, index) => ({
    ...item,
    sourceId: source.id,
    canonicalUrl: `https://${host}/${id}/${index}`,
    publicationType: index === 4 ? "other" : "notice",
    revisionHash: createHash("sha256")
      .update(id + index)
      .digest("hex"),
    observedAt,
  }));
  try {
    await expect(
      await request.post(batches, {
        headers,
        data: { ...batch, batchId: id, observedAt, items },
      }),
    ).toBeOK();

    const params = { query: "2027 保研", source: source.id, pageSize: "1" };
    for (const fold of [false, true]) {
      for (const page of [1, 2, 3, 4]) {
        const result = await request.get("/api/publications", {
          params: { ...params, page: String(page), ...(fold && { fold: "1" }) },
        });
        await expect(result).toBeOK();
        expect(await result.json()).toMatchObject({
          pagination: { total: 3, page, totalPages: 3 },
          data:
            page > 3 ? [] : [{ canonicalUrl: items[page - 1].canonicalUrl }],
        });
      }
    }

    const acronym = await request.get("/api/publications", {
      params: { ...params, query: "人工智能" },
    });
    await expect(acronym).toBeOK();
    expect(await acronym.json()).toMatchObject({
      pagination: { total: 1 },
      data: [{ canonicalUrl: items[5].canonicalUrl }],
    });

    const later = "2026-11-02T12:00:00Z";
    const revision = await request.post(batches, {
      headers,
      data: {
        ...batch,
        batchId: randomUUID(),
        observedAt: later,
        items: [
          {
            ...items[0],
            title: "2027 其他事项",
            observedAt: later,
            revisionHash: createHash("sha256")
              .update(`${id}updated`)
              .digest("hex"),
          },
          {
            sourceId: source.id,
            canonicalUrl: items[1].canonicalUrl,
            observedAt: later,
            tombstone: true,
            revisionHash: createHash("sha256")
              .update(`${id}deleted`)
              .digest("hex"),
          },
        ],
      },
    });
    await expect(revision).toBeOK();
    const remaining = await request.get("/api/publications", { params });
    await expect(remaining).toBeOK();
    expect(await remaining.json()).toMatchObject({
      pagination: { total: 1 },
      data: [{ canonicalUrl: items[2].canonicalUrl }],
    });
  } finally {
    const db = new Client({ connectionString });
    await db.connect();
    try {
      await db.query(
        `DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN
         (SELECT id FROM "Publication" WHERE "sourceId" = $1)`,
        [source.id],
      );
      await db.query('DELETE FROM "PublicationSource" WHERE id = $1', [
        source.id,
      ]);
      await db.query('DELETE FROM "IngestionRun" WHERE "clientRunId" = $1', [
        id,
      ]);
    } finally {
      await db.end();
    }
  }
});

test("activity search combines words with place, date and module on REST and GraphQL", async ({
  request,
}) => {
  const filter = {
    search: "摄影 图书馆",
    dateFrom: "2026-12-20",
    dateTo: "2026-12-20",
  };
  const result = await request.get("/api/catalog/young-events", {
    params: filter,
  });
  await expect(result).toBeOK();
  expect(await result.json()).toMatchObject({
    data: [{ youngId: "dev-young-club-walk" }],
    pagination: { total: 1 },
  });
  const previous = await request.get("/api/catalog/young-events", {
    params: { ...filter, dateFrom: "2026-12-19", dateTo: "2026-12-19" },
  });
  await expect(previous).toBeOK();
  expect(await previous.json()).toMatchObject({
    data: [],
    pagination: { total: 0 },
  });
  const graph = await request.post("/api/graphql", {
    data: {
      query: `query Search($filter: YoungEventFilter) {
      catalog { youngEvents(filter: $filter) { items { youngId } pageInfo { total } } }
    }`,
      variables: { filter: { search: "义工", module: "德育" } },
    },
  });
  await expect(graph).toBeOK();
  expect(await graph.json()).toEqual({
    data: {
      catalog: {
        youngEvents: {
          items: [{ youngId: "dev-young-module-d" }],
          pageInfo: { total: 1 },
        },
      },
    },
  });
});

test("activities search the visible unit and page from event names into locations", async ({
  request,
}) => {
  const endpoint = "/api/catalog/young-events";
  for (const [search, total] of [
    ["Primary Unit 示例", 1],
    ["校团委", 0],
    ["Program Sponsor", 0],
  ] as const) {
    const result = await request.get(endpoint, { params: { search } });
    await expect(result).toBeOK();
    expect((await result.json()).pagination.total).toBe(total);
  }

  const order = ["dev-scenario-young-series", "dev-scenario-young-series-a"];
  for (const page of [1, 2, 3]) {
    const result = await request.get(endpoint, {
      params: { search: "Fixture", pageSize: 1, page },
    });
    await expect(result).toBeOK();
    expect(await result.json()).toMatchObject({
      data: page <= order.length ? [{ youngId: order[page - 1] }] : [],
      pagination: { page, total: 2 },
    });
  }
});
