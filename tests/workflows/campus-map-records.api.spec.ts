import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("new and revised publications use the current room index before any map visits", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const clientRunId = randomUUID();
  const sourceId = "map-" + clientRunId;
  const host = "campus-map.example";
  const publishedAt = "2026-12-20T09:00:00+08:00";
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  async function ingest(room: string, revision: number, markdown = false) {
    const batchId = randomUUID();
    const bytes = Buffer.from("地点：" + room + "。");
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const kind = "body_markdown";
    const objects = markdown
      ? [{ kind, sha256, size: bytes.length, contentType: "text/markdown" }]
      : [];
    const observedAt = `2026-12-2${revision}T09:00:00+08:00`;
    const response = await request.post("/api/ingestion/publications/batches", {
      headers,
      data: {
        protocolVersion: "1",
        producerVersion: "playwright",
        clientRunId,
        batchId,
        observedAt,
        sources: [
          {
            id: sourceId,
            name: "Campus map",
            organizationLevel: "university",
            allowedHosts: [host],
          },
        ],
        items: [
          {
            sourceId,
            canonicalUrl: `https://${host}/${clientRunId}`,
            title: "活动报道",
            publicationType: "news",
            observedAt,
            publishedAt,
            revisionHash: String(markdown ? 3 : revision).repeat(64),
            objects,
            bodyText: markdown
              ? "  "
              : "活动介绍。".repeat(160) + "地点：" + room,
          },
        ],
      },
    });
    await expect(response).toBeOK();
    if (markdown) {
      const plan = await request.post(
        "/api/ingestion/publications/objects/plan",
        { headers, data: { batchId, objects: [{ kind, sha256 }] } },
      );
      await expect(plan).toBeOK();
      const [upload] = (await plan.json()).objects;
      if (upload.status !== "already_present") {
        await expect(
          await request.put(upload.uploadUrl, {
            headers: { ...headers, ...upload.requiredHeaders },
            data: bytes,
          }),
        ).toBeOK();
      }
    }
    return (await response.json()).results[0].publicationId as string;
  }
  async function lookup(params: Record<string, string>, id: string) {
    const result = await request.get("/campus/map/records", { params });
    await expect(result).toBeOK();
    return (await result.json()).reading[id];
  }
  await db.connect();
  try {
    const id = await ingest("3A103", 1);
    expect(await lookup({ q: "3A103" }, id)).toMatchObject({
      rooms: ["3A103"],
    });
    expect(await lookup({ place: "w260224955" }, id)).toMatchObject({
      rooms: ["3A103"],
    });
    expect(await lookup({ q: "西区三教A103" }, id)).toMatchObject({
      rooms: ["3A103"],
    });
    expect(await lookup({ q: "新闻" }, id)).toMatchObject({ rooms: ["3A103"] });
    expect(await ingest("G2-B503", 2)).toEqual(id);
    expect(await lookup({ q: "3A103" }, id)).toBeUndefined();
    expect(await lookup({ place: "w260224955" }, id)).toBeUndefined();
    expect(await lookup({ q: "G2B503" }, id)).toMatchObject({
      rooms: ["G2-B503"],
    });
    expect(await ingest("3A105", 3, true)).toEqual(id);
    // Other workflows can have several batches of pending Markdown. Wait for
    // this revision to be indexed without triggering a map read.
    await expect
      .poll(
        async () => {
          await expect(
            await request.get("/__scheduled", {
              params: { cron: "*/10 * * * *" },
            }),
          ).toBeOK();
          const result = await db.query(
            'SELECT a."markdownIndexed" FROM "Publication" p JOIN "PublicationAnalysis" a ON a."revisionId"=p."currentRevisionId" WHERE p.id=$1',
            [id],
          );
          return result.rows[0]?.markdownIndexed;
        },
        { timeout: 15000, intervals: [200] },
      )
      .toBe(true);
    expect(await lookup({ q: "3A105" }, id)).toMatchObject({
      rooms: ["3A105"],
    });
    expect(await ingest("3A105", 4, true)).toEqual(id);
    expect(await lookup({ q: "3A105" }, id)).toMatchObject({
      rooms: ["3A105"],
    });
    await db.query('UPDATE "Publication" SET "deletedAt"=now() WHERE id=$1', [
      id,
    ]);
    expect(await lookup({ q: "3A105" }, id)).toBeUndefined();
  } finally {
    await db.query(
      'DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN (SELECT id FROM "Publication" WHERE "sourceId"=$1)',
      [sourceId],
    );
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [sourceId]);
    await db.query('DELETE FROM "IngestionRun" WHERE "clientRunId"=$1', [
      clientRunId,
    ]);
    await db.end();
  }
});

test("event reverse lookup follows imports before and after the indexing sweep", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const id = randomUUID();
  await db.connect();
  async function lookup(place: string) {
    const response = await request.get("/campus/map/records", {
      params: { place },
    });
    await expect(response).toBeOK();
    return (await response.json()).relations.events[id]?.rooms;
  }
  async function sweep() {
    await expect(
      await request.get("/__scheduled", { params: { cron: "*/10 * * * *" } }),
    ).toBeOK();
    return (
      await db.query(
        'SELECT "mapPlaceIds" FROM "YoungEvent" WHERE "youngId"=$1',
        [id],
      )
    ).rows[0].mapPlaceIds;
  }
  const west = "w260224955",
    high = "w1435377495";
  try {
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId",name,"isActive","rawJson","startAt","updatedAtUpstream",location)
      VALUES ($1,'地图教室关联',true,'{}',now(),now(),'A103')`,
      [id],
    );
    expect(await lookup(west)).toEqual(["3A103"]);
    expect(await sweep()).toEqual([west]);
    expect(await lookup(west)).toEqual(["3A103"]);
    await db.query(
      `UPDATE "YoungEvent" SET location=NULL, places=$2::jsonb WHERE "youngId"=$1`,
      [id, JSON.stringify([{ placeInfo: "G2RB503" }])],
    );
    expect(await lookup(west)).toBeUndefined();
    expect(await lookup(high)).toEqual(["G2-B503"]);
    expect(await sweep()).toEqual([high]);
    expect(await lookup(high)).toEqual(["G2-B503"]);
    await db.query(`UPDATE "YoungEvent" SET places='[]' WHERE "youngId"=$1`, [
      id,
    ]);
    expect(await lookup(high)).toBeUndefined();
    expect(await sweep()).toEqual([]);
  } finally {
    await db.query('DELETE FROM "YoungEvent" WHERE "youngId"=$1', [id]);
    await db.end();
  }
});

test("public lessons require a known classroom building", async ({
  request,
}) => {
  const endpoint = "/campus/map/lessons?date=2026-12-23";
  expect((await request.get(endpoint)).status()).toBe(400);
  expect((await request.get(`${endpoint}&building=w0`)).status()).toBe(400);
  expect((await request.get(`${endpoint}&building=w298766164`)).ok()).toBe(
    true,
  );
});
