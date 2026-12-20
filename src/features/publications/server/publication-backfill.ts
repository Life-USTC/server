import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { getCloudflarePublicCacheNamespace } from "@/lib/ports/runtime";
import {
  type Article,
  analyzePublication,
  PUBLICATION_ANALYSIS_VERSION,
} from "./publication-analysis";

type Revision = { revisionId: string; item: Article };
type Pending = Article & { id: string; revisionId: string };

const PAGE_SIZE = 400;

/** The same bulk write serves accepted revisions and historical pages. Never
 * rewrite a crawler revision, re-emit an outbox event or advance lastSeenAt.
 * Only the effective type lives on Publication, which has large search indexes. */
export async function writePublicationAnalysis(
  db: Prisma.TransactionClient,
  revisions: Revision[],
) {
  const results = new Map<string, ReturnType<typeof analyzePublication>>();
  for (const { revisionId, item } of revisions) {
    if (item.publicationType !== "other")
      results.set(revisionId, analyzePublication(item));
  }
  if (!results.size) return 0;
  const rows = Array.from(results, ([revisionId, analysis]) => ({
    revisionId,
    ...analysis,
  }));
  // An overlapping edit, withdrawal or newer analysis wins. A revision may
  // become current again, in which case its effective type must be restored.
  const [result] = await db.$queryRaw<{ processed: number }[]>`
    WITH input AS MATERIALIZED (
      SELECT a.* FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
        AS a("revisionId" text,"publicationType" "PublicationType",topics text[],"keywordText" text)
      JOIN "Publication" p ON p."currentRevisionId"=a."revisionId"
      WHERE p."deletedAt" IS NULL AND p."publicationType" IN ('news','notice')
    ), saved AS (
      INSERT INTO "PublicationAnalysis" AS existing ("revisionId",version,topics,"keywordText")
      SELECT "revisionId",${PUBLICATION_ANALYSIS_VERSION},topics,"keywordText" FROM input
      ON CONFLICT ("revisionId") DO UPDATE SET
        version=excluded.version,topics=excluded.topics,"keywordText"=excluded."keywordText"
      WHERE existing.version<=excluded.version
      RETURNING "revisionId"
    ), reclassified AS (
      UPDATE "Publication" p SET "publicationType"=a."publicationType"
      FROM input a JOIN saved USING ("revisionId")
      WHERE p."currentRevisionId"=a."revisionId" AND p."deletedAt" IS NULL
        AND p."publicationType" IN ('news','notice') AND p."publicationType"<>a."publicationType"
    )
    SELECT count(*)::int AS processed FROM saved
  `;
  return result.processed;
}

export async function backfillPublicationAnalysis(db: PrismaClient) {
  // New ingestion writes synchronously. After an empty sweep, audit once a
  // day for any missed historical work. KV is only a hint, never the cursor.
  const cache = getCloudflarePublicCacheNamespace();
  const key = `publication-analysis:complete:v${PUBLICATION_ANALYSIS_VERSION}`;
  if (
    (await cache?.get<boolean>(key, { type: "json" }).catch(() => null)) ===
    true
  )
    return;
  let processed = 0;
  let cursor: string | undefined;
  const end = Date.now() + 20_000;
  for (let page = 0; page < 12 && Date.now() < end; page++) {
    // The stored version is the durable progress marker. A cursor inside a
    // tick avoids scanning the completed prefix again for every page.
    const rows: Pending[] = await db.$queryRaw<Pending[]>`
      SELECT p.id, p."sourceId", r.id AS "revisionId", r."publicationType", p.title,
        left(p.summary,600) AS summary,left(r."bodyText",600) AS "bodyText"
      FROM "Publication" p JOIN "PublicationRevision" r ON r.id=p."currentRevisionId"
      WHERE p."deletedAt" IS NULL AND NOT r."isTombstone"
        AND p."publicationType" IN ('news','notice') AND r."publicationType" IN ('news','notice')
        ${cursor ? Prisma.sql`AND p.id<${cursor}` : Prisma.empty}
        AND coalesce((SELECT version FROM "PublicationAnalysis" a
                      WHERE a."revisionId"=p."currentRevisionId"),0)<${PUBLICATION_ANALYSIS_VERSION}
      ORDER BY p.id DESC LIMIT ${PAGE_SIZE}
    `;
    if (!rows.length) {
      if (page === 0)
        await cache
          ?.put(key, "true", { expirationTtl: 86400 })
          .catch(() => undefined);
      break;
    }
    processed += await writePublicationAnalysis(
      db,
      rows.map((item) => ({ revisionId: item.revisionId, item })),
    );
    if (rows.length < PAGE_SIZE) break;
    cursor = rows[rows.length - 1].id;
  }
  return processed ? { processed } : undefined;
}
