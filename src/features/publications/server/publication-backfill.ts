import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { observeDatabaseOperation } from "@/lib/metrics/database-operation";
import { getCloudflarePublicCacheNamespace } from "@/lib/ports/runtime";
import {
  type Article,
  analyzePublication,
  PUBLICATION_ANALYSIS_VERSION,
} from "./publication-analysis";

type Revision = { revisionId: string; item: Article };
type Candidate = { id: string; revisionId: string };
type Pending = Article & { revisionId: string };

const PAGE_SIZE = 400;
const MAX_PAGES = 12;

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

// Keep the v3 lead filter independent of p so the sweep can hash revision
// IDs without keywordText. Title words can contain spaces. The v4 recruiting
// filter covers both news and notices since service topics can change on either.
// The v5 venue rules also apply to existing notices. Future versions
// default to a full refresh.
function analysisIsCurrent(version: number) {
  return version === 5
    ? Prisma.sql`a.version>=2
        AND (a.version>=3 OR NOT (
          (a.topics @> ARRAY['奖学金'] AND a."keywordText" LIKE '%优先%')
          OR (a."keywordText" LIKE '%地点%' AND a."keywordText" LIKE ANY(ARRAY['%报告时间%','%讲座时间%','%活动时间%']))
          OR (a."keywordText" LIKE '%time:%' AND a."keywordText" LIKE '%room:%')
        ))
        AND (a.version>=3 OR p."publicationType"='notice'
          OR NOT (p."normalizedTitle" LIKE ANY(ARRAY['%邀%请%函%','%征%稿%','%办%法%','%明%日%开%','%明%日%举%'])))
        AND (a.version>=4 OR NOT (p."normalizedTitle" LIKE ANY(
          ARRAY['%招%聘%','%宣%讲%会%','%就%业%宣%讲%','%校%招%','%春%招%','%秋%招%','%双%选%会%']
        )))
        AND (a.version>=5 OR NOT (
          p."normalizedTitle" LIKE ANY(ARRAY['%预%告%','%抢%先%知%','%高%新%专%场%'])
          OR (p."publicationType"='news' AND p."normalizedTitle" LIKE ANY(
            ARRAY['%征%集%令%','%招%聘%启%事%','%对%接%会%']))
        ))`
    : Prisma.sql`a.version>=${version}`;
}

export async function backfillPublicationAnalysis(db: PrismaClient) {
  // Only a full, empty sweep may suppress work for the day. A short-lived
  // position can disappear or lag behind without losing durable progress.
  const cache = getCloudflarePublicCacheNamespace();
  const key = `publication-analysis:complete:v${PUBLICATION_ANALYSIS_VERSION}`;
  const hint = await cache
    ?.get<true | { before: string }>(key, { type: "json" })
    .catch(() => null);
  if (hint === true) return;
  let cursor = typeof hint?.before === "string" ? hint.before : undefined;
  let processed = 0;
  const end = Date.now() + 20_000;
  const current = Prisma.sql`SELECT 1 FROM "PublicationAnalysis" a
    WHERE a."revisionId"=p."currentRevisionId"
      AND ${analysisIsCurrent(PUBLICATION_ANALYSIS_VERSION)}`;
  const eligible = Prisma.sql`
    FROM "Publication" p JOIN "PublicationRevision" r ON r.id=p."currentRevisionId"
    WHERE p."deletedAt" IS NULL AND NOT r."isTombstone"
      AND p."publicationType" IN ('news','notice') AND r."publicationType" IN ('news','notice')`;

  // Pending revisions can be very sparse. Find a tick's IDs with one anti-join
  // instead of probing past every intervening article for each new page.
  // NULLS LAST discourages a backward scan without changing non-null ID order.
  const candidates = (before?: string) =>
    observeDatabaseOperation(
      "publications.analysis_sweep",
      () =>
        db.$queryRaw<Candidate[]>`
        SELECT p.id, r.id AS "revisionId" ${eligible}
          ${before ? Prisma.sql`AND p.id<${before}` : Prisma.empty}
          AND NOT EXISTS (${current})
        ORDER BY p.id DESC NULLS LAST LIMIT ${PAGE_SIZE * MAX_PAGES}
      `,
    );

  let pending = await candidates(cursor);
  if (!pending.length && cursor && Date.now() < end) {
    // An empty suffix cannot prove that no earlier revisions were missed.
    cursor = undefined;
    pending = await candidates();
  }
  if (!pending.length && !cursor) {
    await cache
      ?.put(key, "true", { expirationTtl: 86400 })
      .catch(() => undefined);
    return;
  }

  for (let i = 0; i < pending.length && Date.now() < end; i += PAGE_SIZE) {
    const page = pending.slice(i, i + PAGE_SIZE);
    const ids = page.map((item) => item.revisionId);
    // Only load one page of text. An edit, withdrawal or newer analysis
    // between discovery and this read can shrink it without ending the scan.
    const rows = await observeDatabaseOperation(
      "publications.analysis_seek",
      () =>
        db.$queryRaw<Pending[]>`
        SELECT p."sourceId", r.id AS "revisionId", r."publicationType", p.title, p."publishedAt",
          left(p.summary,600) AS summary,left(r."bodyText",600) AS "bodyText"
        ${eligible} AND p."currentRevisionId"=ANY(${ids}::text[]) AND (${current}) IS NULL
      `,
    );
    processed += await observeDatabaseOperation(
      "publications.analysis_apply",
      () =>
        writePublicationAnalysis(
          db,
          rows.map((item) => ({ revisionId: item.revisionId, item })),
        ),
    );
    cursor = page.length === PAGE_SIZE ? page[page.length - 1].id : undefined;
  }
  if (processed && cursor)
    await cache
      ?.put(key, JSON.stringify({ before: cursor }), { expirationTtl: 3600 })
      .catch(() => undefined);
  else if (hint) await cache?.delete(key).catch(() => undefined);
  return processed ? { processed } : undefined;
}
