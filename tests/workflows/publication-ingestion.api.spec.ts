import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("article detail lists every public reprint in Shanghai date and time order", async ({
  request,
}) => {
  const clientRunId = randomUUID();
  const host = "reprints.example";
  const source = {
    id: "reprints",
    name: "Reprints",
    organizationLevel: "office",
  };
  const observedAt = "2026-09-02T12:00:00+08:00";
  const items = Array.from({ length: 25 }, (_, i) => ({
    sourceId: source.id,
    canonicalUrl: `https://${host}/${clientRunId}/${i}`,
    title: `${i === 0 ? "ＲＥＰＲＩＮＴ" : "reprint"} ${clientRunId}`,
    publicationType: i === 24 ? "other" : "news",
    revisionHash: createHash("sha256")
      .update(`${clientRunId}-${i}`)
      .digest("hex"),
    observedAt,
    publishedAt:
      i === 23
        ? "2026-09-01T15:59:59Z"
        : i === 22
          ? null
          : i === 1
            ? "2026-09-02T15:59:59.123Z"
            : "2026-09-01T16:00:00Z",
  }));
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers: { "X-Publication-Ingestion-Secret": "local-publication-workflow" },
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId,
      batchId: randomUUID(),
      observedAt,
      sources: [{ ...source, allowedHosts: [host] }],
      items,
    },
  });
  await expect(batch).toBeOK();
  const { results } = await batch.json();
  const read = await request.get(
    `/api/publications/${results[0].publicationId}`,
  );
  await expect(read).toBeOK();
  const { alsoPublishedIn } = await read.json();
  const tied = items
    .slice(2, 22)
    .map((_, i) => i + 2)
    .sort((a, b) =>
      results[a].publicationId < results[b].publicationId ? -1 : 1,
    );
  expect(alsoPublishedIn).toEqual(
    [1, ...tied, 22].map((i) => ({
      id: results[i].publicationId,
      canonicalUrl: items[i].canonicalUrl,
      source,
      publishedAt:
        i === 1
          ? "2026-09-02T23:59:59.123+08:00"
          : i === 22
            ? null
            : "2026-09-02T00:00:00+08:00",
    })),
  );
  const otherDay = await request.get(
    `/api/publications/${results[23].publicationId}`,
  );
  await expect(otherDay).toBeOK();
  expect((await otherDay.json()).alsoPublishedIn).toEqual([]);
});

test("publication retries and repairs preserve the winning revision and its history", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const batches = "/api/ingestion/publications/batches";
  const secret = "local-publication-workflow";
  const headers = { "X-Publication-Ingestion-Secret": secret };
  const clientRunId = randomUUID();
  const host = "ingestion-workflow.example";
  const sourceId = `news-${clientRunId}`;
  const secondSourceId = `other-${clientRunId}`;
  const run = {
    protocolVersion: "1",
    producerVersion: "playwright",
    clientRunId,
    sources: [{ id: sourceId, name: "Workflow news", allowedHosts: [host] }],
  };
  const article = {
    sourceId,
    canonicalUrl: `https://${host}/notice`,
    title: "Course registration",
    reporter: "Registrar",
    publicationType: "notice",
    revisionHash: "a".repeat(64),
    observedAt: "2026-09-01",
  };
  const withdrawal = {
    sourceId,
    canonicalUrl: `https://${host}/withdrawn`,
    observedAt: "2026-09-02",
    revisionHash: "f".repeat(64),
    tombstone: true,
  };
  const first = {
    ...run,
    batchId: randomUUID(),
    observedAt: article.observedAt,
    items: [
      article,
      { ...article, canonicalUrl: "https://outside.example/notice" },
      withdrawal,
    ],
  };

  await db.connect();
  try {
    await test.step("reject non-crawler requests without recording a run or batch", async () => {
      const attempts: Record<string, string>[] = [
        {},
        { "X-Publication-Ingestion-Secret": "wrong" },
        { Authorization: `Bearer ${secret}` },
      ];
      for (const attempt of attempts) {
        const denied = await request.post(batches, {
          headers: attempt,
          data: first,
        });
        expect(denied.status()).toBe(401);
        expect(await denied.json()).toEqual({ error: "Unauthorized" });
      }
      const saved = await db.query(
        `SELECT 1 FROM "IngestionRun" WHERE "clientRunId" = $1
         UNION ALL SELECT 1 FROM "IngestionBatch" WHERE "batchId" = $2`,
        [clientRunId, first.batchId],
      );
      expect(saved.rows).toEqual([]);
    });

    const initial =
      await test.step("register one notice and replay its receipt", async () => {
        const created = await request.post(batches, { headers, data: first });
        expect(created.status()).toBe(200);
        const receipt = await created.json();
        expect(JSON.stringify(receipt)).not.toContain(secret);
        expect(receipt.results).toMatchObject([
          {
            status: "created",
            publicationId: expect.any(String),
            revisionId: expect.any(String),
          },
          { status: "rejected", publicationId: null, revisionId: null },
          { status: "unchanged", publicationId: null, revisionId: null },
        ]);
        const replay = await request.post(batches, { headers, data: first });
        expect(replay.status()).toBe(200);
        expect(await replay.json()).toEqual(receipt);
        const conflict = await request.post(batches, {
          headers,
          data: {
            ...first,
            items: [
              { ...article, title: "Different notice" },
              ...first.items.slice(1),
            ],
          },
        });
        expect(conflict.status()).toBe(409);
        const stored = await db.query(
          `SELECT b.result FROM "IngestionRun" r
           LEFT JOIN "IngestionBatch" b ON b."runId" = r.id
           WHERE r."clientRunId" = $1`,
          [clientRunId],
        );
        expect(stored.rows).toEqual([{ result: receipt }]);
        return receipt.results[0];
      });

    const { publicationId, revisionId } = initial;
    const missing = { ...article, canonicalUrl: `https://${host}/missing` };
    await test.step("reject a changed attribution under an immutable hash and roll back the preceding insert", async () => {
      const invalid = await request.post(batches, {
        headers,
        data: {
          ...run,
          batchId: randomUUID(),
          observedAt: "2026-09-02",
          items: [missing, { ...article, reporter: "Different office" }],
        },
      });
      expect(invalid.status()).toBe(400);
      const saved = await db.query(
        `SELECT id, "currentRevisionId" FROM "Publication" WHERE "sourceId" = $1`,
        [sourceId],
      );
      expect(saved.rows).toEqual([
        { id: publicationId, currentRevisionId: revisionId },
      ]);
    });

    const correction = {
      ...article,
      revisionHash: "b".repeat(64),
      observedAt: "2026-09-02T10:00:00",
      title: "Registration opens",
    };
    const winner = {
      ...correction,
      title: "Registration extended",
      revisionHash: "d".repeat(64),
    };
    const corrected = await request.post(batches, {
      headers,
      data: {
        ...run,
        batchId: randomUUID(),
        observedAt: correction.observedAt,
        items: [
          correction,
          winner,
          { ...correction, revisionHash: "c".repeat(64) },
          { ...article, revisionHash: "f".repeat(64) },
          { ...article, canonicalUrl: withdrawal.canonicalUrl },
          withdrawal,
        ],
      },
    });
    await expect(corrected).toBeOK();
    const { results } = await corrected.json();
    const [opening, latest, , , draft, deleted] = results;
    const current = { publicationId, revisionId: latest.revisionId };
    expect(results).toMatchObject([
      { status: "updated", publicationId },
      { status: "updated", publicationId, revisionId: expect.any(String) },
      { status: "unchanged", ...current },
      { status: "unchanged", ...current },
      { status: "created", publicationId: expect.any(String) },
      {
        status: "updated",
        publicationId: draft.publicationId,
        revisionId: expect.any(String),
      },
    ]);
    const removed = await request.get(
      `/api/publications/${draft.publicationId}`,
    );
    expect(removed.status()).toBe(404);
    // A newly created record has a deferred pointer write. The later tombstone must win.
    const tombstone = await db.query(
      `SELECT r.id, r."isTombstone" FROM "Publication" p
       JOIN "PublicationRevision" r ON r.id = p."currentRevisionId"
       WHERE p.id = $1 AND p."deletedAt" IS NOT NULL`,
      [draft.publicationId],
    );
    expect(tombstone.rows).toEqual([
      { id: deleted.revisionId, isTombstone: true },
    ]);

    await test.step("serve the Home fallback before notice reads recover", async () => {
      const path = "/_internal/home/notices";
      // Home must use the public list order, including ties and undated items.
      const before = await request.get(path);
      await expect(before).toBeOK();
      const healthy = await before.json();
      const list = await request.get("/api/publications?pageSize=5");
      await expect(list).toBeOK();
      const { data } = await list.json();
      expect(data.length).toBeGreaterThan(0);
      expect(healthy.notices).toMatchObject(
        data.map(
          (row: {
            id: string;
            source: { name: string };
            revision: { title: string };
          }) => ({
            href: `/news/${row.id}`,
            meta: row.source.name,
            title: row.revision.title,
          }),
        ),
      );

      await db.query("BEGIN");
      try {
        await db.query("SET LOCAL lock_timeout = '5s'");
        await db.query('LOCK TABLE "Publication" IN ACCESS EXCLUSIVE MODE');
        const responses = await Promise.allSettled(
          ["/", path].map((url) => request.get(url, { timeout: 8_000 })),
        );
        const [home, retry] = responses.map((response) => {
          if (response.status === "rejected") throw response.reason;
          return response.value;
        });
        await expect(home).toBeOK();
        expect(home.headers()["cache-control"]).toContain("no-store");
        expect(await home.body()).not.toHaveLength(0);
        await expect(retry).toBeOK();
        expect(retry.headers()["cache-control"]).toContain("no-store");
        expect(await retry.json()).toEqual({ notices: null });

        // Both responses finished while this transaction still blocked the reads.
        const pending = await db.query(
          `SELECT DISTINCT pid FROM pg_locks
           WHERE relation = '"Publication"'::regclass AND mode = 'AccessShareLock'
             AND NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`,
        );
        expect(pending.rows).toHaveLength(2);
      } finally {
        await db.query("ROLLBACK");
      }
      const recovered = await request.get(path);
      await expect(recovered).toBeOK();
      expect(await recovered.json()).toEqual(healthy);
    });

    await test.step("repair a missing notice without moving the current pointer or observation times", async () => {
      const observedAt = "2026-09-03";
      const repair = await request.post(batches, {
        headers,
        data: {
          ...run,
          batchId: randomUUID(),
          observedAt,
          revisionPolicy: "missingOnly",
          items: [
            { ...article, observedAt, revisionHash: "e".repeat(64) },
            missing,
          ],
        },
      });
      await expect(repair).toBeOK();
      const repaired = await repair.json();
      expect(repaired.results).toMatchObject([
        { status: "unchanged", ...current },
        { status: "created", canonicalUrl: missing.canonicalUrl },
      ]);
      const recovered = await request.get(
        `/api/publications/${repaired.results[1].publicationId}`,
      );
      await expect(recovered).toBeOK();
      expect(await recovered.json()).toMatchObject({
        canonicalUrl: missing.canonicalUrl,
      });
      const detail = await request.get(`/api/publications/${publicationId}`);
      await expect(detail).toBeOK();
      expect(await detail.json()).toMatchObject({
        revision: {
          id: current.revisionId,
          title: winner.title,
          revisionHash: winner.revisionHash,
          reporter: article.reporter,
          observedAt: "2026-09-02T10:00:00+08:00",
        },
      });
      const history = await db.query(
        `SELECT p."firstSeenAt" AT TIME ZONE 'UTC' AS first,
                p."lastSeenAt" AT TIME ZONE 'UTC' AS last,
                p."currentRevisionId", array_agg(r.id ORDER BY r."revisionHash") AS revisions
         FROM "Publication" p JOIN "PublicationRevision" r ON r."publicationId" = p.id
         WHERE p.id = $1 GROUP BY p.id`,
        [publicationId],
      );
      expect(history.rows).toEqual([
        {
          first: new Date("2026-08-31T16:00:00Z"),
          last: new Date("2026-09-02T02:00:00Z"),
          currentRevisionId: current.revisionId,
          revisions: [revisionId, opening.revisionId, current.revisionId],
        },
      ]);
      const events = await db.query(
        `SELECT payload->>'revisionId' AS id FROM "PublicationEventOutbox"
         WHERE "aggregateId" = $1 ORDER BY payload->>'revisionHash'`,
        [publicationId],
      );
      expect(events.rows).toEqual([
        { id: revisionId },
        { id: opening.revisionId },
        { id: current.revisionId },
      ]);
    });

    await test.step("retry a fresh batch and attach each initial revision to its own publication", async () => {
      const items = [
        {
          ...article,
          sourceId: secondSourceId,
          canonicalUrl: `https://${host}/fresh-z`,
          title: "Fresh Z",
        },
        {
          ...article,
          sourceId: secondSourceId,
          canonicalUrl: `https://${host}/fresh-a`,
          title: "Fresh A",
        },
        {
          ...article,
          canonicalUrl: `https://${host}/fresh-z`,
          title: "Another publisher",
        },
      ];
      const fresh = {
        ...run,
        sources: [
          ...run.sources,
          {
            id: secondSourceId,
            name: "Other news",
            allowedHosts: [host],
            blockedHosts: [`blocked.${host}`],
            maxImagesPerPage: 5,
          },
        ],
        batchId: randomUUID(),
        observedAt: article.observedAt,
        items,
      };
      const object = {
        kind: "body_markdown",
        sha256: article.revisionHash,
        size: 40,
        contentType: "text/markdown",
      };
      const failed = await request.post(batches, {
        headers,
        data: {
          ...fresh,
          items: [
            { ...items[0], objects: [object] },
            { ...items[1], objects: [{ ...object, size: object.size + 1 }] },
            items[2],
          ],
        },
      });
      expect(failed.status()).toBe(400);
      expect(await failed.json()).toMatchObject({
        error: `Object manifest does not match body_markdown/${object.sha256}`,
      });
      const rolledBack = await db.query(
        `SELECT 1 FROM "Publication" WHERE "sourceId" = ANY($1::text[]) AND "canonicalUrl" = ANY($2::text[])
         UNION ALL SELECT 1 FROM "IngestionBatch" WHERE "batchId" = $3`,
        [
          [sourceId, secondSourceId],
          items.map(({ canonicalUrl }) => canonicalUrl),
          fresh.batchId,
        ],
      );
      expect(rolledBack.rows).toEqual([]);

      const retry = await request.post(batches, { headers, data: fresh });
      await expect(retry).toBeOK();
      const receipt = await retry.json();
      expect(receipt.results).toMatchObject(
        items.map(({ sourceId, canonicalUrl }) => ({
          sourceId,
          canonicalUrl,
          status: "created",
          publicationId: expect.any(String),
          revisionId: expect.any(String),
        })),
      );
      for (const [index, entry] of receipt.results.entries()) {
        const detail = await request.get(
          `/api/publications/${entry.publicationId}`,
        );
        await expect(detail).toBeOK();
        expect(await detail.json()).toMatchObject({
          source: { id: items[index].sourceId },
          canonicalUrl: items[index].canonicalUrl,
          revision: { id: entry.revisionId, title: items[index].title },
        });
      }
      // The same publication date and last-seen time leave the ID as the tie-breaker.
      const list = await request.get(
        `/api/publications?source=${secondSourceId}`,
      );
      await expect(list).toBeOK();
      expect((await list.json()).data).toMatchObject([
        { id: receipt.results[0].publicationId },
        { id: receipt.results[1].publicationId },
      ]);
      const replay = await request.post(batches, { headers, data: fresh });
      await expect(replay).toBeOK();
      expect(await replay.json()).toEqual(receipt);

      await test.step("roll back fresh groups and retain ordered decisions in a mixed batch", async () => {
        const [known, unchanged, anotherSource] = items;
        const observedAt = "2026-09-05";
        const changed = {
          ...known,
          observedAt,
          title: "Corrected registration details",
          revisionHash: "c".repeat(64),
        };
        const crossSourceCorrection = {
          ...anotherSource,
          observedAt,
          title: "Other publisher correction",
          revisionHash: "d".repeat(64),
        };
        const [newZ, newA, newY, newB] = ["z", "a", "y", "b"].map((suffix) => ({
          ...known,
          observedAt,
          canonicalUrl: `https://${host}/mixed-${suffix}`,
          title: `New article ${suffix}`,
        }));
        const mixed = {
          ...fresh,
          sources: [{ id: secondSourceId, name: "Other news" }, ...run.sources],
          batchId: randomUUID(),
          observedAt,
          items: [
            newZ,
            newA,
            changed,
            newY,
            newB,
            crossSourceCorrection,
            unchanged,
          ],
        };
        const persisted = async () =>
          (
            await db.query(
              `SELECT p."canonicalUrl", p."currentRevisionId",
            (SELECT count(*)::int FROM "PublicationRevision" v WHERE v."publicationId" = p.id) AS revisions,
            (SELECT count(*)::int FROM "PublicationEventOutbox" e WHERE e."aggregateId" = p.id) AS events
           FROM "Publication" p
           WHERE p."sourceId" = $1 OR (p."sourceId" = $2 AND p."canonicalUrl" = $3)
           ORDER BY p."sourceId", p."canonicalUrl"`,
              [secondSourceId, sourceId, anotherSource.canonicalUrl],
            )
          ).rows;
        const original = await persisted();
        expect(original).toHaveLength(3);
        const rejected = await request.post(batches, {
          headers,
          data: {
            ...mixed,
            items: [
              ...mixed.items.slice(0, -1),
              { ...unchanged, title: "Different content under the same hash" },
            ],
          },
        });
        expect(rejected.status()).toBe(400);
        expect(await rejected.json()).toEqual({
          error:
            "A revision hash cannot change its stored publication semantics",
        });
        expect(await persisted()).toEqual(original);

        const accepted = await request.post(batches, { headers, data: mixed });
        await expect(accepted).toBeOK();
        const mixedReceipt = await accepted.json();
        expect(mixedReceipt.results).toMatchObject(
          mixed.items.map(({ canonicalUrl, revisionHash }, index) => ({
            canonicalUrl,
            revisionHash,
            status: [
              "created",
              "created",
              "updated",
              "created",
              "created",
              "updated",
              "unchanged",
            ][index],
          })),
        );
        expect(mixedReceipt.results[6]).toEqual({
          ...receipt.results[1],
          status: "unchanged",
        });
        for (const [index, originalIndex] of [
          [2, 0],
          [5, 2],
        ] as const) {
          const { publicationId, revisionId } = mixedReceipt.results[index];
          expect(publicationId).toBe(
            receipt.results[originalIndex].publicationId,
          );
          expect(revisionId).not.toBe(
            receipt.results[originalIndex].revisionId,
          );
          const detail = await request.get(
            `/api/publications/${publicationId}`,
          );
          await expect(detail).toBeOK();
          expect((await detail.json()).revision).toMatchObject({
            id: revisionId,
            title: mixed.items[index].title,
          });
        }
        const replay = await request.post(batches, { headers, data: mixed });
        await expect(replay).toBeOK();
        expect(await replay.json()).toEqual(mixedReceipt);

        const sourceSettings = async () =>
          (
            await db.query(
              'SELECT "allowedHosts", "blockedHosts", "maxImagesPerPage" FROM "PublicationSource" WHERE id = $1',
              [secondSourceId],
            )
          ).rows[0];
        const settings = {
          allowedHosts: [host],
          blockedHosts: [`blocked.${host}`],
          maxImagesPerPage: 5,
        };
        expect(await sourceSettings()).toEqual(settings);
        const observedAgain = "2026-09-07";
        const beforeRecrawl = await persisted();
        const recrawl = await request.post(batches, {
          headers,
          data: {
            ...mixed,
            sources: [
              ...run.sources,
              {
                id: secondSourceId,
                name: "Other news",
                blockedHosts: [],
                maxImagesPerPage: null,
              },
            ],
            batchId: randomUUID(),
            observedAt: observedAgain,
            items: [changed, crossSourceCorrection].map((item) => ({
              ...item,
              observedAt: observedAgain,
            })),
          },
        });
        await expect(recrawl).toBeOK();
        expect(await sourceSettings()).toEqual({
          ...settings,
          blockedHosts: [],
          maxImagesPerPage: null,
        });
        const repeated = await recrawl.json();
        expect(repeated.results).toEqual(
          [2, 5].map((index) => mixedReceipt.results[index]),
        );
        expect(await persisted()).toEqual(beforeRecrawl);
        const observations = await db.query(
          `SELECT "observedAt"::text AS at FROM "PublicationRevision" WHERE id = ANY($1::text[])`,
          [
            [
              mixedReceipt.results[2].revisionId,
              mixedReceipt.results[5].revisionId,
            ],
          ],
        );
        expect(observations.rows).toEqual([
          { at: "2026-09-06 16:00:00" },
          { at: "2026-09-06 16:00:00" },
        ]);
      });
    });
    await test.step("keep a large collection on one revision and reject excess manifests before writing", async () => {
      const objects = Array.from({ length: 201 }, (_, index) => ({
        kind: "asset",
        sha256: createHash("sha256")
          .update(`${clientRunId}/${index}`)
          .digest("hex"),
        size: 40,
        contentType: "application/pdf",
        filename: `guide-${index}.pdf`,
      }));
      const collection = {
        ...article,
        canonicalUrl: `https://${host}/collection`,
        revisionHash: "b".repeat(64),
      };
      const batch = {
        ...run,
        batchId: randomUUID(),
        observedAt: article.observedAt,
      };
      try {
        const tooMany = await request.post(batches, {
          headers,
          data: { ...batch, items: [{ ...collection, objects }] },
        });
        expect(tooMany.status()).toBe(400);
        const data = {
          ...batch,
          items: [{ ...collection, objects: objects.slice(0, 200) }],
        };
        const accepted = await request.post(batches, { headers, data });
        await expect(accepted).toBeOK();
        const receipt = await accepted.json();
        expect(receipt.results[0].status).toBe("created");
        const replay = await request.post(batches, { headers, data });
        await expect(replay).toBeOK();
        expect(await replay.json()).toEqual(receipt);
        const stored = await db.query(
          `SELECT l.filename, c."expectedSha256" AS sha256 FROM "PublicationObjectLink" l
             JOIN "IngestionBatchObject" c ON c."objectId" = l."objectId"
             JOIN "IngestionBatch" b ON c."batchId" = b.id
            WHERE l."revisionId" = $1 AND b."batchId" = $2 AND l.role = 'asset'`,
          [receipt.results[0].revisionId, batch.batchId],
        );
        expect(stored.rows).toHaveLength(200);
        expect(stored.rows).toEqual(
          expect.arrayContaining(
            objects
              .slice(0, 200)
              .map(({ filename, sha256 }) => ({ filename, sha256 })),
          ),
        );
      } finally {
        await db.query(
          `DELETE FROM "PublicationObject" WHERE kind = 'asset' AND sha256 = ANY($1::text[])`,
          [objects.map((object) => object.sha256)],
        );
      }
    });
  } finally {
    try {
      const sources = [sourceId, secondSourceId];
      await db.query(
        `DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN
       (SELECT id FROM "Publication" WHERE "sourceId" = ANY($1::text[]))`,
        [sources],
      );
      await db.query(
        'DELETE FROM "PublicationSource" WHERE id = ANY($1::text[])',
        [sources],
      );
      await db.query('DELETE FROM "IngestionRun" WHERE "clientRunId" = $1', [
        clientRunId,
      ]);
    } finally {
      await db.end();
    }
  }
});

test("a current revision belongs to its publication and deleting it clears just the pointer", async () => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const source = randomUUID();
  const a = randomUUID(),
    b = randomUUID(),
    revision = randomUUID();
  try {
    await db.query("SET ROLE life_ustc_runtime");
    await db.query(
      `INSERT INTO "PublicationSource"(id,name,"updatedAt") VALUES ($1,'News',now())`,
      [source],
    );
    await db.query(
      `INSERT INTO "Publication"(id,"sourceId","canonicalUrl",title,"publicationType","updatedAt")
      SELECT id,$1,'https://ingestion.example/'||id,'News','news',now()
      FROM unnest($2::text[]) AS p(id)`,
      [source, [a, b]],
    );
    await db.query(
      `INSERT INTO "PublicationRevision"(id,"publicationId","revisionHash","observedAt","publicationType")
      VALUES ($1,$2,repeat('a',64),now(),'news')`,
      [revision, b],
    );
    const assign = `UPDATE "Publication" SET "currentRevisionId"=$1 WHERE id=$2`;
    await expect(db.query(assign, [revision, a])).rejects.toMatchObject({
      code: "23503",
    });
    await db.query(assign, [revision, b]);
    await db.query("RESET ROLE");
    await db.query(`DELETE FROM "PublicationRevision" WHERE id=$1`, [revision]);
    expect(
      (
        await db.query(
          `SELECT id,"currentRevisionId" FROM "Publication" WHERE "sourceId"=$1`,
          [source],
        )
      ).rows,
    ).toEqual(
      expect.arrayContaining([
        { id: a, currentRevisionId: null },
        { id: b, currentRevisionId: null },
      ]),
    );
  } finally {
    await db.query("RESET ROLE");
    await db.query(`DELETE FROM "PublicationSource" WHERE id=$1`, [source]);
    await db.end();
  }
});
