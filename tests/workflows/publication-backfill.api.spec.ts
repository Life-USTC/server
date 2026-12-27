import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PUBLICATION_ANALYSIS_VERSION } from "../../src/features/publications/server/publication-analysis";
import { openPublicationBindings } from "./publication-setup";
import { openDatabase } from "./setup";

test("archive work resumes below the last full batch and revisits gaps above it", async ({
  request,
}) => {
  const db = await openDatabase();
  const source = `history-${randomUUID()}`;
  const run = async () => {
    await expect(
      await request.get("/__scheduled", { params: { cron: "*/10 * * * *" } }),
    ).toBeOK();
    const rows = await db.query(
      `SELECT right(p.id,4) AS suffix FROM "Publication" p
        LEFT JOIN "PublicationAnalysis" a ON a."revisionId"=p."currentRevisionId"
        WHERE p."sourceId"=$1 AND a."revisionId" IS NULL ORDER BY p.id`,
      [source],
    );
    return rows.rows.map((row) => row.suffix);
  };

  const worker = await openPublicationBindings();
  const cache = worker.env.PUBLIC_CACHE;
  const analysisKey = `publication-analysis:complete:v${PUBLICATION_ANALYSIS_VERSION}`;
  try {
    await cache.delete(analysisKey);
    await db.query(
      `INSERT INTO "PublicationSource"(id,name,"updatedAt") VALUES ($1,'History',now())`,
      [source],
    );
    // Twelve pages of 400 fit in a tick. Leave a short tail for the next one.
    await db.query(
      `WITH articles AS (
        INSERT INTO "Publication"(id,"sourceId","canonicalUrl",title,"publicationType","updatedAt")
        SELECT $1::text||'-'||lpad(n::text,4,'0'),$1,'https://history.example/'||n,
          CASE WHEN n=1 THEN '校园班车时刻表' ELSE '历史报道' END,'news',now()
        FROM generate_series(1,4803) n RETURNING id
      )
      INSERT INTO "PublicationRevision"(id,"publicationId","revisionHash","observedAt","publicationType")
      SELECT id,id,repeat('a',64),now(),'news' FROM articles`,
      [source],
    );
    await db.query(
      `UPDATE "Publication" SET "currentRevisionId"=id WHERE "sourceId"=$1`,
      [source],
    );
    expect(await run()).toEqual(["0001", "0002", "0003"]);

    // Work can arrive above the cursor between ticks. A completed suffix
    // alone must never set the daily completion marker.
    await db.query(`DELETE FROM "PublicationAnalysis" WHERE "revisionId"=$1`, [
      `${source}-4803`,
    ]);
    expect(await run()).toEqual(["4803"]);
    const response = await request.get(`/api/publications/${source}-0001`);
    await expect(response).toBeOK();
    expect(await response.json()).toMatchObject({ publicationType: "news" });
    expect(await run()).toEqual([]);
    expect(await run()).toEqual([]);
  } finally {
    try {
      await db.query(`DELETE FROM "PublicationSource" WHERE id=$1`, [source]);
    } finally {
      try {
        await cache.delete(analysisKey);
      } finally {
        await Promise.all([db.end(), worker.dispose()]);
      }
    }
  }
});
