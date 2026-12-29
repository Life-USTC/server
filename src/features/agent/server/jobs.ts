import { publicPublicationWhereSql } from "@/features/publications/server/publication-public-visibility";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import {
  BudgetExceeded,
  expireUsage,
  hasRunDiagnostics,
  measured,
} from "./accounting";
import { ANALYSIS_VERSION, type Proposal, proposal } from "./analysis";
import { analysisProblem } from "./analysis-problem";
import { automaticProjection } from "./automatic-projection";
import { type CampusData, campus } from "./campus";

export const controlKey = `publication-v${ANALYSIS_VERSION}`;
const pageSize = 120;
const maxAttempts = 3;
const visibility = publicPublicationWhereSql();
type Job = {
  revisionId: string;
  publicationId: string;
  attempts: number;
  runId: string;
  dailyLimit: number;
  live: boolean;
  previous?: unknown;
};
const fromSource = Prisma.sql`
 FROM "Publication" p JOIN "PublicationRevision" cr ON cr.id=p."currentRevisionId"
 JOIN "PublicationSource" s ON s.id=p."sourceId"`;

export async function discoverJobs(db: PrismaClient, now: Date) {
  return db.$transaction(async (tx) => {
    const [control] = await tx.$queryRaw<
      {
        enabledAt: Date;
        archiveDays: number;
        scanBefore: string | null;
        scanFinished: Date | null;
      }[]
    >`
   SELECT * FROM "PublicationAgentControl" WHERE key=${controlKey} AND "enabledAt" IS NOT NULL FOR UPDATE`;
    if (!control) return 0;
    const queued = await tx.publicationAgentJob.count({
      where: { version: ANALYSIS_VERSION, status: "queued" },
    });
    const scan = async (live: boolean) => {
      const age = live
        ? Prisma.sql`cr."createdAt">=${control.enabledAt}`
        : Prisma.sql`cr."createdAt"<${control.enabledAt} AND COALESCE(p."publishedAt",p."createdAt")>=${new Date(+now - control.archiveDays * 86400000)}`;
      const boundary =
        !live && control.scanBefore
          ? Prisma.sql`AND cr.id<${control.scanBefore}`
          : Prisma.empty;
      const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT cr.id ${fromSource}
    WHERE ${visibility} AND ${age} ${boundary}
      AND NOT EXISTS(SELECT 1 FROM "PublicationAgentJob" j WHERE j."revisionId"=cr.id AND j.version=${ANALYSIS_VERSION})
    ORDER BY cr.id DESC LIMIT ${pageSize}`;
      if (rows.length)
        await tx.publicationAgentJob.createMany({
          data: rows.map((row) => ({
            revisionId: row.id,
            version: ANALYSIS_VERSION,
            status: "queued",
            live,
          })),
          skipDuplicates: true,
        });
      if (!live)
        await tx.publicationAgentControl.update({
          where: { key: controlKey },
          data:
            rows.length < pageSize
              ? { scanBefore: null, scanFinished: now }
              : { scanBefore: rows.at(-1)?.id, scanFinished: null },
        });
      return rows.length;
    };
    const fresh = await scan(true);
    const scanDue =
      !control.scanFinished || +control.scanFinished < +now - 86400000;
    return (
      fresh +
      (queued < pageSize && control.archiveDays > 0 && scanDue
        ? await scan(false)
        : 0)
    );
  });
}

export async function claimJob(db: PrismaClient, now: Date) {
  const runId = crypto.randomUUID();
  const [claim] = await db.$queryRaw<Job[]>`
  WITH candidate AS (
    SELECT j."revisionId",cr."publicationId",c."dailyLimit",j.status='review' OR j.proposal IS NOT NULL AS replay
    FROM "PublicationAgentJob" j
    JOIN "PublicationRevision" cr ON cr.id=j."revisionId"
    JOIN "PublicationAgentControl" c ON c.key=${controlKey} AND c."enabledAt" IS NOT NULL
    WHERE j.version=${ANALYSIS_VERSION} AND (j.status='review' OR (j.status IN ('queued','running') AND j."nextAt"<=${now}))
    ORDER BY j.live DESC,j."nextAt",j."revisionId" DESC LIMIT 1 FOR UPDATE OF j SKIP LOCKED
  )
  UPDATE "PublicationAgentJob" j
  SET status='running',problem=NULL,live=CASE WHEN c.replay THEN false ELSE j.live END,
  attempts=CASE WHEN j.status='review' THEN 1 ELSE j.attempts+1 END,
  "runId"=CASE WHEN c.replay THEN COALESCE(j."runId",${runId}) ELSE ${runId} END,"nextAt"=${new Date(+now + 120000)},"updatedAt"=${now}
  FROM candidate c WHERE j."revisionId"=c."revisionId" AND j.version=${ANALYSIS_VERSION}
  RETURNING j."revisionId",c."publicationId",j.attempts,j."runId",c."dailyLimit",j.live,CASE WHEN c.replay THEN coalesce(j.proposal,'{}'::jsonb) END AS previous`;
  return claim;
}

export async function settleJob(
  db: Prisma.TransactionClient,
  claim: Job,
  patch: Prisma.PublicationAgentJobUpdateManyMutationInput,
) {
  const result = await db.publicationAgentJob.updateMany({
    where: {
      revisionId: claim.revisionId,
      version: ANALYSIS_VERSION,
      status: "running",
      runId: claim.runId,
      attempts: claim.attempts,
    },
    data: patch,
  });
  return result.count;
}

type Article = NonNullable<Awaited<ReturnType<CampusData["article"]>>>;

// Commit only facts backed by the current article. A skipped event link does
// not block unrelated facts or create a task for an administrator.
async function publish(
  tx: Prisma.TransactionClient,
  claim: Job,
  article: Article & { sourceId: string },
  draft: Proposal,
) {
  const { revisionId, live } = claim;
  const { items, summary, tags, highlights, skipped } =
    await automaticProjection(tx, article, draft, revisionId);
  const visible = Boolean(
    items.length || summary || tags.length || highlights.length,
  );
  const status = !visible
    ? "skipped"
    : skipped.length
      ? "partial"
      : "published";
  const problem = visible ? null : (skipped[0]?.reason ?? "unsupported_source");
  const applied = await settleJob(tx, claim, {
    // Until the additive migration lands the previous constraint accepts
    // only the original two terminal result states.
    status: (await hasRunDiagnostics(tx))
      ? status
      : visible
        ? "approved"
        : "rejected",
    problem,
    proposal: {
      ...draft,
      automaticLinks: items.flatMap((i) => (i.youngId ? [i.youngId] : [])),
      skipped,
    },
  });
  if (!applied) return "stale";
  if (!visible && claim.previous != null)
    await tx.campusBrief.deleteMany({
      where: { revisionId, version: ANALYSIS_VERSION },
    });
  if (visible) {
    const fields = {
      version: ANALYSIS_VERSION,
      intent: draft.intent,
      summary,
      tags,
      highlights,
      imageIds: [
        ...new Set(
          items.flatMap((item) => (item.imageId ? [item.imageId] : [])),
        ),
      ],
    };
    await tx.campusBrief.upsert({
      where: { revisionId },
      create: { revisionId, ...fields },
      update: fields,
    });
    // A legacy mixed proposal may already have published a live Young card.
    // Preserve those matches without opting any new fields into alerts.
    const alreadyLive = new Set(
      claim.previous == null
        ? []
        : (
            await tx.campusItem.findMany({
              where: { revisionId, live: true },
              select: { occurrence: true },
            })
          ).map((item) => item.occurrence),
    );
    await tx.campusItem.deleteMany({ where: { revisionId } });
    if (items.length)
      await tx.campusItem.createMany({
        data: items.map((item) => ({
          ...item,
          live: live || alreadyLive.has(item.occurrence),
        })),
      });
  }
  return status;
}

async function commitProjection(
  db: PrismaClient,
  claim: Job,
  article: Article,
  draft: Proposal,
) {
  // A late answer cannot resurrect a withdrawn article or replace a newer
  // worker's result. Verify both revision and lease inside this transaction.
  return db.$transaction(async (tx) => {
    const [current] = await tx.$queryRaw<{ id: string; sourceId: string }[]>`
      SELECT cr.id,p."sourceId" ${fromSource} WHERE ${visibility} AND cr.id=${claim.revisionId}
      FOR SHARE OF p,cr`;
    if (!current) {
      await settleJob(tx, claim, { status: "stale" });
      return "stale";
    }
    return publish(
      tx,
      claim,
      { ...article, sourceId: current.sourceId },
      draft,
    );
  });
}

export async function processJob(
  db: PrismaClient,
  claim: Job,
  data: CampusData,
  key: string,
  transport?: typeof fetch,
) {
  const finish = (patch: Prisma.PublicationAgentJobUpdateManyMutationInput) =>
    settleJob(db, claim, patch);
  if (claim.attempts > maxAttempts) {
    await finish({ status: "failed", problem: "expired" });
    return "failed";
  }
  try {
    const signal = AbortSignal.timeout(45000);
    const article = await data.article(claim.publicationId, signal);
    if (article?.revisionId !== claim.revisionId) {
      await finish({ status: "stale" });
      return "stale";
    }
    if (
      article.body.length > 16000 ||
      (!article.body.trim() && !article.imageIds?.length)
    ) {
      await finish({ status: "missing", problem: "source" });
      return "missing";
    }
    // Reuse proposals written by the previous Worker. No new model call,
    // budget reservation or historical reminder for retiring the old queue.
    if (claim.previous != null) {
      const parsed = proposal.safeParse(claim.previous);
      if (!parsed.success) {
        await finish({ status: "failed", problem: "invalid_schema" });
        return "failed";
      }
      return await commitProjection(db, claim, article, parsed.data);
    }
    const result = await measured(
      db,
      {
        id: claim.runId,
        revisionId: claim.revisionId,
        purpose: "publication",
        version: ANALYSIS_VERSION,
        budgets: [{ bucket: "publication", limit: claim.dailyLimit }],
      },
      (meter) =>
        campus(
          { publicationId: claim.publicationId },
          { ...data, article: async () => article },
          key,
          signal,
          transport,
          meter,
          { verifyPosters: true },
        ),
    );
    if (!result || !("status" in result) || result.status !== "candidate") {
      await finish({ status: "missing", problem: "source" });
      return "missing";
    }
    return await commitProjection(db, claim, article, {
      ...result.proposal,
      eventChoices: result.eventChoices,
    });
  } catch (error) {
    if (error instanceof BudgetExceeded) {
      await finish({
        status: "queued",
        attempts: { decrement: 1 },
        runId: null,
      });
      return "limited";
    }
    const status = claim.attempts >= maxAttempts ? "failed" : "queued";
    await finish({
      status,
      nextAt: new Date(Date.now() + 60000 * 2 ** claim.attempts),
      problem: analysisProblem(error),
    });
    return status;
  }
}

// New articles, backfill and stored proposals share a bounded queue. Never
// hold a claim transaction open across inference or the image fetch.
export async function runPublicationJobs(
  db: PrismaClient,
  data: CampusData,
  key: string,
) {
  const started = Date.now();
  await expireUsage(db);
  const discovered = await discoverJobs(db, new Date());
  let processed = 0;
  let failed = 0;
  for (let i = 0; i < 24 && Date.now() - started < 120000; i++) {
    const job = await claimJob(db, new Date());
    if (!job) break;
    const outcome = await processJob(db, job, data, key);
    if (outcome === "limited") break;
    if (outcome === "failed" || outcome === "queued") failed++;
    processed++;
  }
  return { discovered, processed, failed };
}
