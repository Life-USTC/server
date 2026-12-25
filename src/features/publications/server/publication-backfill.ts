import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { savePublicationAnalysis } from "@/generated/prisma/sql/savePublicationAnalysis";
import { observeDatabaseOperation } from "@/lib/metrics/database-operation";
import { getCloudflarePublicCacheNamespace } from "@/lib/ports/runtime";
import {
  type Article,
  analyzePublication,
  PUBLICATION_ANALYSIS_VERSION,
} from "./publication-analysis";
import {
  destinations,
  indexMarkdownDestinations,
} from "./publication-destinations";
import { publicPublicationWhereSql } from "./publication-public-visibility";

type Revision = { revisionId: string; item: Article };
type Candidate = { id: string; revisionId: string; bytes: number };
type Pending = Article & { revisionId: string };

const PAGE_SIZE = 400;
const MAX_PAGES = 12;

/** The same bulk write serves accepted revisions and historical pages. Never
 * rewrite a crawler revision, re-emit an outbox event or advance lastSeenAt.
 * Restore any old platform override on Publication without changing the revision. */
export async function writePublicationAnalysis(
  db: Prisma.TransactionClient,
  revisions: Revision[],
) {
  const results = new Map<
    string,
    ReturnType<typeof analyzePublication> & ReturnType<typeof destinations>
  >();
  for (const { revisionId, item } of revisions) {
    if (item.publicationType !== "other")
      results.set(revisionId, {
        ...analyzePublication(item),
        ...destinations(item),
      });
  }
  if (!results.size) return 0;
  const rows = Array.from(results, ([revisionId, analysis]) => ({
    revisionId,
    ...analysis,
  }));
  // An overlapping edit, withdrawal or newer analysis wins. A revision may
  // become current again, in which case its source type must be restored.
  const [result] = await db.$queryRawTyped(
    savePublicationAnalysis(JSON.stringify(rows), PUBLICATION_ANALYSIS_VERSION),
  );
  if (result.processed === null)
    throw new Error("Missing publication analysis count");
  return result.processed;
}

export async function backfillPublicationAnalysis(db: PrismaClient) {
  await indexMarkdownDestinations(db, PUBLICATION_ANALYSIS_VERSION);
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
      AND a.version>=${PUBLICATION_ANALYSIS_VERSION}`;
  const eligible = Prisma.sql`
    FROM "Publication" p JOIN "PublicationRevision" cr ON cr.id=p."currentRevisionId"
    WHERE ${publicPublicationWhereSql()}`;

  // Pending revisions can be very sparse. Find a tick's IDs with one anti-join
  // instead of probing past every intervening article for each new page.
  // NULLS LAST discourages a backward scan without changing non-null ID order.
  const candidates = (before?: string) =>
    observeDatabaseOperation(
      "publications.analysis_sweep",
      () =>
        db.$queryRaw<Candidate[]>`
        SELECT p.id, cr.id AS "revisionId", coalesce(octet_length(cr."bodyText"),0) + coalesce(octet_length(cr.summary),0) AS bytes ${eligible}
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

  for (let i = 0; i < pending.length && Date.now() < end; ) {
    // Bound full-text reads by bytes as well as row count.
    const start = i;
    let bytes = 0;
    while (
      i < pending.length &&
      i - start < PAGE_SIZE &&
      (i === start || bytes + pending[i].bytes <= 2_000_000)
    )
      bytes += pending[i++].bytes;
    const page = pending.slice(start, i);
    const ids = page.map((item) => item.revisionId);
    // Only load one page of text. An edit, withdrawal or newer analysis
    // between discovery and this read can shrink it without ending the scan.
    const rows = await observeDatabaseOperation(
      "publications.analysis_seek",
      () =>
        db.$queryRaw<Pending[]>`
        SELECT p."sourceId", cr.id AS "revisionId", cr."publicationType", p.title, p."publishedAt",
          cr.summary,cr."bodyText"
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
    cursor =
      i < pending.length || pending.length === PAGE_SIZE * MAX_PAGES
        ? page[page.length - 1].id
        : undefined;
  }
  if (processed && cursor)
    await cache
      ?.put(key, JSON.stringify({ before: cursor }), { expirationTtl: 3600 })
      .catch(() => undefined);
  else if (hint) await cache?.delete(key).catch(() => undefined);
  return processed ? { processed } : undefined;
}
