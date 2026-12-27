import * as z from "zod";
import { publicPublicationWhereSql } from "@/features/publications/server/publication-public-visibility";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { writeAuditLog } from "@/lib/audit/write-audit-log";
import {
  formatShanghaiTimestamp,
  startOfShanghaiDay,
} from "@/lib/time/shanghai-format";
import {
  ANALYSIS_VERSION,
  itemInterval,
  occurrenceId,
  type Proposal,
  proposal,
  statement,
} from "./analysis";
import { currentItemsSql } from "./items";
import { controlKey } from "./jobs";

export const reviewStatuses = [
  "review",
  "approved",
  "queued",
  "running",
  "missing",
  "failed",
  "rejected",
  "stale",
] as const;
const status = z.enum(reviewStatuses);
const version = ANALYSIS_VERSION;
const joinJobs = Prisma.sql`
 FROM "PublicationAgentJob" j
 JOIN "Publication" p ON p."currentRevisionId"=j."revisionId"
 JOIN "PublicationRevision" cr ON cr.id=p."currentRevisionId"
 JOIN "PublicationSource" s ON s.id=p."sourceId"
 WHERE j.version=${version} AND ${publicPublicationWhereSql()}`;
type JobRow = {
  revisionId: string;
  publicationId: string;
  source: string;
  title: string;
  status: string;
  runId: string | null;
  attempts: number;
  updatedAt: Date;
  live: boolean;
};

export async function reviewPage(db: PrismaClient, query: URLSearchParams) {
  const filter = status.catch("review").parse(query.get("state"));
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(100000)
    .catch(1)
    .parse(query.get("page"));
  const since = startOfShanghaiDay();
  const limit = 12;
  const [control, counts, rows, usage, latest] = await Promise.all([
    db.publicationAgentControl.findUnique({ where: { key: controlKey } }),
    db.$queryRaw<
      { status: string; count: number }[]
    >`SELECT j.status,count(*)::int AS count ${joinJobs} GROUP BY j.status`,
    db.$queryRaw<JobRow[]>`
   SELECT j."revisionId",p.id AS "publicationId",s.name AS source,p.title,j.status,j."runId",j.attempts,j."updatedAt",j.live
   ${joinJobs} AND j.status=${filter} ORDER BY j."updatedAt" DESC,j."revisionId" LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    db.agentRun.groupBy({
      by: ["purpose", "status"],
      where: { startedAt: { gte: since } },
      _count: true,
      _sum: {
        inputTokens: true,
        cachedTokens: true,
        outputTokens: true,
        elapsedMs: true,
      },
    }),
    db.agentRun.findMany({ orderBy: { startedAt: "desc" }, take: 10 }),
  ]);
  const selected =
    rows.find((row) => row.revisionId === query.get("revision")) ?? rows[0];
  const raw =
    selected &&
    (await db.publicationAgentJob.findUnique({
      where: {
        revisionId_version: { revisionId: selected.revisionId, version },
      },
      select: { proposal: true, runId: true, problem: true },
    }));
  const parsed = proposal.safeParse(raw?.proposal);
  const candidate =
    parsed.success && raw?.runId === selected?.runId ? parsed.data : null;
  if (candidate && filter === "approved" && selected) {
    const accepted = await db.campusBrief.findUnique({
      where: { revisionId: selected.revisionId },
      include: { items: { orderBy: { position: "asc" } } },
    });
    if (accepted) {
      candidate.summary = accepted.summary;
      candidate.tags = accepted.tags;
      candidate.items = accepted.items.map((i) => ({
        ...candidate.items[i.position],
        title: i.title,
        locations: i.locations,
        audiences: i.audiences,
        youngId: i.youngId,
        tags: i.tags,
        action: i.action,
        start: i.startsAt
          ? formatShanghaiTimestamp(i.startsAt).slice(
              0,
              i.startDay ? 10 : undefined,
            )
          : null,
        end: i.endsAt
          ? formatShanghaiTimestamp(
              i.endDay ? new Date(+i.endsAt - 1) : i.endsAt,
            ).slice(0, i.endDay ? 10 : undefined)
          : null,
      }));
    }
  }
  const [events, related] = await Promise.all([
    db.youngEvent.findMany({
      where: {
        sourceMissing: false,
        youngId: {
          in: [
            ...(candidate?.items.flatMap((i) =>
              i.youngId ? [i.youngId] : [],
            ) ?? []),
            ...(filter === "review" ? (candidate?.eventChoices ?? []) : []),
          ],
        },
      },
      orderBy: [{ startAt: "asc" }, { youngId: "asc" }],
      select: { youngId: true, name: true, startAt: true, location: true },
    }),
    candidate?.items.some((i) => i.related)
      ? db.$queryRaw<
          { occurrence: string; title: string; publicationId: string }[]
        >`
    SELECT occurrence,title,"publicationId" FROM (${currentItemsSql(Prisma.sql`ci.occurrence=ANY(${candidate.items.flatMap((i) => (i.related ? [i.related] : []))}::text[])`)}) prior`
      : [],
  ]);
  return {
    control,
    filter,
    page,
    limit,
    totals: Object.fromEntries(counts.map((c) => [c.status, c.count])),
    rows,
    usage,
    latest,
    selected,
    candidate,
    events,
    related,
  };
}

export class ReviewConflict extends Error {}
const adminInput = z.enum([
  "start",
  "pause",
  "retry",
  "approve",
  "reject",
  "retract",
  "queue",
]);
type ReviewActor = { userId: string; requestId: string };
export async function reviewAction(
  db: PrismaClient,
  actor: ReviewActor,
  form: FormData,
) {
  const operation = adminInput.parse(form.get("operation"));
  const now = new Date();
  return db.$transaction(async (tx) => {
    const audit = (targetId: string) =>
      writeAuditLog(
        {
          action: "admin_campus_review",
          channel: "web",
          ...actor,
          targetType: "campus_analysis",
          targetId,
          metadata: { operation, version },
        },
        tx,
      );
    if (operation === "start" || operation === "pause") {
      const current = await tx.publicationAgentControl.findUnique({
        where: { key: controlKey },
      });
      const patch =
        operation === "start"
          ? {
              enabledAt: current?.enabledAt ?? now,
              archiveDays: z.coerce
                .number()
                .int()
                .min(0)
                .max(36500)
                .parse(form.get("archiveDays")),
              dailyLimit: z.coerce
                .number()
                .int()
                .min(1)
                .max(10000)
                .parse(form.get("dailyLimit")),
              scanBefore: null,
              scanFinished: null,
            }
          : { enabledAt: null };
      await tx.publicationAgentControl.upsert({
        where: { key: controlKey },
        create: { key: controlKey, ...patch },
        update: patch,
      });
      await audit(controlKey);
      return;
    }
    const id = z.string().min(1).max(80).parse(form.get("target"));
    const key =
      operation === "queue" ? Prisma.sql`p.id=${id}` : Prisma.sql`cr.id=${id}`;
    const [row] = await tx.$queryRaw<{ revisionId: string }[]>`
    SELECT cr.id AS "revisionId" FROM "Publication" p
    JOIN "PublicationRevision" cr ON cr.id=p."currentRevisionId"
    JOIN "PublicationSource" s ON s.id=p."sourceId"
    WHERE ${key} AND ${publicPublicationWhereSql()} FOR SHARE OF p,cr`;
    if (!row) throw new ReviewConflict();
    const { revisionId } = row;
    if (operation === "queue") {
      const inserted = await tx.publicationAgentJob.createMany({
        data: [{ revisionId, version, status: "queued" }],
        skipDuplicates: true,
      });
      if (!inserted.count) throw new ReviewConflict();
    } else {
      const runId = z.string().min(1).parse(form.get("runId"));
      const allowed =
        operation === "retract"
          ? ["approved"]
          : operation === "retry"
            ? ["failed", "missing", "rejected", "stale", "review"]
            : ["review"];
      const updated = await tx.publicationAgentJob.updateMany({
        where: { revisionId, version, runId, status: { in: allowed } },
        data:
          operation === "retry"
            ? {
                status: "queued",
                nextAt: now,
                attempts: 0,
                runId: null,
                proposal: Prisma.DbNull,
                problem: null,
              }
            : { status: operation === "approve" ? "approved" : "rejected" },
      });
      if (!updated.count) throw new ReviewConflict();
      if (operation === "approve") {
        const job = await tx.publicationAgentJob.findUniqueOrThrow({
          where: { revisionId_version: { revisionId, version } },
        });
        const draft = proposal.parse(job.proposal);
        await approve(tx, revisionId, draft, job.live, form, now);
      } else {
        // Retry and rejection also withdraw any partial automatic links.
        await tx.campusBrief.deleteMany({ where: { revisionId, version } });
      }
    }
    await audit(revisionId);
  });
}

function lines(value: FormDataEntryValue | null) {
  return [
    ...new Set(
      z
        .string()
        .max(1800)
        .parse(value)
        .split(/\r?\n/)
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ];
}
async function approve(
  tx: Prisma.TransactionClient,
  revisionId: string,
  draft: Proposal,
  live: boolean,
  form: FormData,
  approvedAt: Date,
) {
  const { intent, highlights, imageIds } = draft;
  const tags = proposal.shape.tags.parse(
    form.has("tags") ? lines(form.get("tags")) : draft.tags,
  );
  const summary = proposal.shape.summary.parse(
    form.get("summary") ?? draft.summary,
  );
  const fields = {
    version,
    intent,
    tags,
    summary,
    highlights,
    imageIds,
    approvedAt,
  };
  await tx.campusBrief.upsert({
    where: { revisionId },
    create: { revisionId, ...fields },
    update: fields,
  });
  await tx.campusItem.deleteMany({ where: { revisionId } });
  const items: Prisma.CampusItemCreateManyInput[] = [];
  for (const [position, original] of draft.items.entries()) {
    if (form.has(`skip-${position}`)) continue;
    const it = { ...original };
    const field = (key: string) => form.get(`${key}-${position}`);
    for (const key of ["locations", "audiences", "tags"] as const) {
      if (field(key) !== null) it[key] = lines(field(key));
    }
    for (const key of ["start", "end", "action"] as const) {
      if (field(key) !== null)
        it[key] = z.string().trim().parse(field(key)) || null;
    }
    it.title = statement.shape.title.parse(field("title") ?? it.title);
    statement.parse(it);
    let interval: ReturnType<typeof itemInterval>;
    try {
      interval = itemInterval(it);
    } catch {
      throw new ReviewConflict();
    }

    const unlink = form.has(`unlink-${position}`);
    const choice = field("youngId");
    if (unlink) it.youngId = null;
    else if (choice !== null && choice !== it.youngId) {
      if (
        it.kind !== "activity" ||
        it.change !== "announcement" ||
        typeof choice !== "string" ||
        (choice && !draft.eventChoices?.includes(choice))
      )
        throw new ReviewConflict();
      it.youngId = choice || null;
    }
    if (it.change !== "announcement" && !it.related) throw new ReviewConflict();
    if (it.related) {
      const [earlier] = await tx.$queryRaw<
        { kind: string; youngId: string | null }[]
      >`
       SELECT kind,"youngId" FROM (${currentItemsSql(Prisma.sql`ci.occurrence=${it.related}`)}) AS prior`;
      if (
        earlier?.kind !== it.kind ||
        (earlier.youngId && it.youngId && earlier.youngId !== it.youngId)
      )
        throw new ReviewConflict();
      if (!unlink) it.youngId ??= earlier.youngId;
    }
    if (
      it.youngId &&
      !(await tx.youngEvent.count({
        where: { youngId: it.youngId, sourceMissing: false },
      }))
    )
      throw new ReviewConflict();
    const {
      title,
      change,
      kind,
      evidence,
      imageId,
      locations,
      audiences,
      youngId,
      action,
    } = it;
    items.push({
      revisionId,
      position,
      title,
      change,
      kind,
      evidence,
      imageId,
      locations,
      audiences,
      tags: it.tags,
      youngId,
      action,
      live,
      occurrence: occurrenceId(it, revisionId, position),
      ...interval,
    });
  }
  if (new Set(items.map((i) => i.occurrence)).size !== items.length)
    throw new ReviewConflict();
  if (items.length) await tx.campusItem.createMany({ data: items });
}
