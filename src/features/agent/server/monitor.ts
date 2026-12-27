import { publicPublicationWhereSql } from "@/features/publications/server/publication-public-visibility";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import {
  formatShanghaiDate,
  startOfShanghaiDayMs,
} from "@/lib/time/shanghai-format";
import { ANALYSIS_VERSION } from "./analysis";
import { controlKey } from "./jobs";

const visibleJobs = Prisma.sql`
  FROM "PublicationAgentJob" j
  JOIN "Publication" p ON p."currentRevisionId"=j."revisionId"
  JOIN "PublicationRevision" cr ON cr.id=p."currentRevisionId"
  JOIN "PublicationSource" s ON s.id=p."sourceId"
  WHERE j.version=${ANALYSIS_VERSION} AND ${publicPublicationWhereSql()}`;

const jobStates = {
  queued: ["queued", "review"],
  running: ["running"],
  failed: ["failed"],
  published: ["published", "approved"],
  partial: ["partial"],
  skipped: ["skipped", "rejected", "missing", "stale"],
};
const runFailures = ["failed", "abandoned"];
const runStates = {
  running: ["running"],
  complete: ["complete"],
  failed: runFailures,
};
const purposes = ["all", "publication", "web", "channel", "qq"] as const;
const windows = { "24h": 1, "7d": 7, "30d": 30 } as const;
const failures = Prisma.sql`r.status=ANY(${runFailures}::text[])`;
const dayMs = 86400000;
const hourMs = 3600000;

type QueueState = keyof typeof jobStates;
type Summary = {
  calls: number;
  complete: number;
  failed: number;
  running: number;
  input: number;
  cached: number;
  output: number;
  p95: number | null;
};
type Bucket = { at: Date; calls: number; failed: number };
type Run = {
  id: string;
  purpose: string;
  model: string;
  version: number;
  status: string;
  tools: string[];
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  elapsedMs: number | null;
  startedAt: Date;
  finishedAt: Date | null;
  problem: string | null;
  publicationId: string | null;
  title: string | null;
};
type RawJob = {
  title: string;
  publicationId: string;
  source: string;
  status: string;
  updatedAt: Date;
  nextAt: Date;
  problem: string | null;
  attempts: number;
  live: boolean;
  runId: string | null;
  summary: boolean;
  tagCount: number;
  highlightCount: number;
  itemCount: number;
  linkCount: number;
  skipped: unknown;
};

const skipReasons = new Set([
  "ambiguous_event",
  "missing_schedule",
  "conflicting_schedule",
  "unsupported_source",
  "unverified_change",
  "duplicate_occurrence",
]);

function getSkipped(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 12).flatMap((entry: unknown) => {
    if (!entry || typeof entry !== "object") return [];
    const { position, reason } = entry as Record<string, unknown>;
    return typeof position === "number" &&
      Number.isInteger(position) &&
      position >= 0 &&
      position < 12 &&
      typeof reason === "string" &&
      skipReasons.has(reason)
      ? [{ position, reason }]
      : [];
  });
}

function keyOf<T extends object>(value: string | null, keys: T) {
  return value !== null && Object.hasOwn(keys, value)
    ? (value as Extract<keyof T, string>)
    : null;
}

function normalizeJobStatus(status: string) {
  for (const [label, values] of Object.entries(jobStates))
    if (values.includes(status)) return label as QueueState;
  return "skipped";
}

export async function monitorPage(db: PrismaClient, query: URLSearchParams) {
  const view = query.get("view") === "jobs" ? "jobs" : "runs";
  const range = keyOf(query.get("range"), windows) ?? "24h";
  const purpose =
    purposes.find((value) => value === query.get("purpose")) ?? "all";
  const requestedState = query.get("state");
  const jobState = keyOf(requestedState, jobStates);
  const runState = keyOf(requestedState, runStates);
  const state = (view === "jobs" ? jobState : runState) ?? "all";
  const requestedPage = Number(query.get("page"));
  const limit = 15;
  const now = new Date();
  const since = new Date(+now - windows[range] * dayMs);
  const hourly = range === "24h";
  const bucketAt = hourly
    ? Prisma.sql`date_trunc('hour',r."startedAt")`
    : Prisma.sql`date_trunc('day',r."startedAt"+interval '8 hours')-interval '8 hours'`;
  const purposeFilter =
    purpose === "all"
      ? Prisma.sql`true`
      : purpose === "qq"
        ? Prisma.sql`r.purpose LIKE 'qq!_%' ESCAPE '!'`
        : Prisma.sql`r.purpose=${purpose}`;
  const runScope = Prisma.sql`
    r."startedAt">=${since} AND r."startedAt"<=${now}
    AND ${purposeFilter}`;
  const runFilter = runState
    ? Prisma.sql`${runScope} AND r.status=ANY(${runStates[runState]}::text[])`
    : runScope;
  const jobFilter = jobState
    ? Prisma.sql`AND j.status=ANY(${jobStates[jobState]}::text[])`
    : Prisma.empty;

  const [control, [budget], counts, [summary], buckets, [runTotal]] =
    await Promise.all([
      db.publicationAgentControl.findUnique({
        where: { key: controlKey },
        select: {
          enabledAt: true,
          archiveDays: true,
          dailyLimit: true,
          scanFinished: true,
          updatedAt: true,
        },
      }),
      db.$queryRaw<{ runs: number }[]>`
        SELECT runs FROM "AgentBudget"
        WHERE bucket='publication' AND day=${formatShanghaiDate(now)}::date`,
      db.$queryRaw<{ status: string; count: number }[]>`
        SELECT j.status,count(*)::int AS count ${visibleJobs} GROUP BY j.status`,
      db.$queryRaw<Summary[]>`
        SELECT count(*)::int AS calls,
          (count(*) FILTER(WHERE r.status='complete'))::int AS complete,
          (count(*) FILTER(WHERE ${failures}))::int AS failed,
          (count(*) FILTER(WHERE r.status='running'))::int AS running,
          coalesce(sum(r."inputTokens"),0)::float8 AS input,
          coalesce(sum(r."cachedTokens"),0)::float8 AS cached,
          coalesce(sum(r."outputTokens"),0)::float8 AS output,
          percentile_disc(0.95) WITHIN GROUP(ORDER BY r."elapsedMs") AS p95
        FROM "AgentRun" r WHERE ${runScope}`,
      db.$queryRaw<Bucket[]>`
        SELECT ${bucketAt} AS at,count(*)::int AS calls,
          (count(*) FILTER(WHERE ${failures}))::int AS failed
        FROM "AgentRun" r WHERE ${runScope} GROUP BY 1`,
      view === "runs" && runState
        ? db.$queryRaw<{ total: number }[]>`
          SELECT count(*)::int AS total FROM "AgentRun" r WHERE ${runFilter}`
        : [],
    ]);
  const queue = {
    queued: 0,
    running: 0,
    failed: 0,
    published: 0,
    partial: 0,
    skipped: 0,
  };
  for (const row of counts) queue[normalizeJobStatus(row.status)] += row.count;
  const total =
    view === "jobs"
      ? jobState
        ? queue[jobState]
        : Object.values(queue).reduce((sum, count) => sum + count, 0)
      : (runTotal?.total ?? summary.calls);
  const page = Number.isSafeInteger(requestedPage)
    ? Math.min(
        Math.max(1, requestedPage),
        Math.max(1, Math.ceil(total / limit)),
      )
    : 1;
  const offset = (page - 1) * limit;
  const firstBucket = hourly
    ? Math.floor(+since / hourMs) * hourMs
    : startOfShanghaiDayMs(since);
  const knownBuckets = new Map(buckets.map((bucket) => [+bucket.at, bucket]));
  const trend: Bucket[] = [];
  for (let at = firstBucket; at <= +now; at += hourly ? hourMs : dayMs)
    trend.push(
      knownBuckets.get(at) ?? { at: new Date(at), calls: 0, failed: 0 },
    );

  // Older databases lack the two diagnostics columns. Reading them from the
  // selected records as JSON lets the monitor operate while migrations catch up.
  const runs =
    view === "runs"
      ? await db.$queryRaw<Run[]>`
    WITH page AS MATERIALIZED (
      SELECT r.id,r.purpose,r.model,r.version,r.status,r.tools,r."inputTokens",
        r."cachedTokens",r."outputTokens",r."elapsedMs",r."startedAt",r."finishedAt",
        to_jsonb(r)->>'problem' AS problem, to_jsonb(r)->>'revisionId' AS "revisionId"
      FROM "AgentRun" r WHERE ${runFilter}
      ORDER BY r."startedAt" DESC,r.id DESC LIMIT ${limit} OFFSET ${offset}
    )
    SELECT r.id,r.purpose,r.model,r.version,r.status,r.tools,r."inputTokens",
      r."cachedTokens",r."outputTokens",r."elapsedMs",r."startedAt",r."finishedAt",
      r.problem, visible."publicationId",visible.title
    FROM page r
    LEFT JOIN LATERAL (
      SELECT j."revisionId" FROM "PublicationAgentJob" j
      WHERE r.purpose='publication' AND r."revisionId" IS NULL
        AND j."runId"=r.id AND j.version=r.version LIMIT 1
    ) previous ON true
    LEFT JOIN LATERAL (
      SELECT p.id AS "publicationId",COALESCE(cr.title,p.title) AS title
      FROM "PublicationRevision" cr
      JOIN "Publication" p ON p."currentRevisionId"=cr.id
      JOIN "PublicationSource" s ON s.id=p."sourceId"
      WHERE r.purpose='publication'
        AND cr.id=COALESCE(r."revisionId",previous."revisionId")
        AND ${publicPublicationWhereSql()}
    ) visible ON true
    ORDER BY r."startedAt" DESC,r.id DESC`
      : [];
  const jobRows =
    view === "jobs"
      ? await db.$queryRaw<RawJob[]>`
    WITH page AS MATERIALIZED (
      SELECT j."revisionId",j.status,j."updatedAt",j."nextAt",j.problem,j.attempts,
        j.live,j."runId",j.proposal->'skipped' AS skipped, p.id AS "publicationId",
        COALESCE(cr.title,p.title) AS title, s.name AS source
      ${visibleJobs} ${jobFilter}
      ORDER BY j."updatedAt" DESC,j."revisionId" DESC LIMIT ${limit} OFFSET ${offset}
    )
    SELECT r."publicationId",r.title,r.source,r.status,r."updatedAt",r."nextAt",
      r.problem,r.attempts,r.live,r."runId",r.skipped,
      COALESCE(btrim(b.summary)<>'',false) AS summary,
      COALESCE(cardinality(b.tags),0) AS "tagCount",
      COALESCE(cardinality(b.highlights),0) AS "highlightCount",
      items."itemCount",items."linkCount"
    FROM page r
    LEFT JOIN "CampusBrief" b ON b."revisionId"=r."revisionId"
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS "itemCount",
        (count(*) FILTER(WHERE i."youngId" IS NOT NULL))::int AS "linkCount"
      FROM "CampusItem" i WHERE i."revisionId"=r."revisionId"
    ) items
    ORDER BY r."updatedAt" DESC,r."revisionId" DESC`
      : [];
  return {
    view,
    range,
    purpose,
    state,
    page,
    limit,
    total,
    control,
    usedToday: budget?.runs ?? 0,
    queue,
    summary,
    trend,
    runs,
    jobs: jobRows.map((row) => ({
      ...row,
      status: normalizeJobStatus(row.status),
      skipped: getSkipped(row.skipped),
    })),
  };
}
