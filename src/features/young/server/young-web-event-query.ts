import { Prisma } from "@/generated/prisma/client";
import type { AppLocale } from "@/i18n/config";
import { recordPublicDataDeadline } from "@/lib/cache/public-data-freshness";
import { ilike } from "@/lib/query-filter-helpers";
import type { YoungListPageCopy } from "@/lib/shell/page-copy";
import { parseDateInput } from "@/lib/time/parse-date-input";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";
import { youngWebCategory } from "../lib/young-event-category";
import {
  nextYoungEventChange,
  youngCreditPhase,
  youngEventStatus,
  youngStatusMatcher,
} from "../lib/young-event-status";
import { matchesYoungEventsView } from "../lib/young-event-view";
import type { buildYoungEventListQuery } from "./young-event-query";
import type { YoungEventRecord } from "./young-event-service";

export function noticeDeadline(value: string | null | undefined) {
  const date = value?.includes(":") ? parseDateInput(value) : null;
  return date ? formatShanghaiTimestamp(date) : null;
}

// Batch related titles, counts and optional school deadlines for just this
// page. Standalone events without an active notice need no additional read.
export async function readWebEventContext(
  db: Prisma.TransactionClient,
  records: (Pick<
    YoungEventRecord,
    | "youngId"
    | "categoryCode"
    | "status"
    | "activityStatusCode"
    | "sourceMissing"
  > & { seriesParentYoungId?: string | null })[],
) {
  const ids: string[] = [];
  const notices: string[] = [];
  for (const row of records) {
    const inNotice = youngCreditPhase(row)?.inNotice;
    if (inNotice) notices.push(row.youngId);
    if (inNotice || row.seriesParentYoungId || row.categoryCode === "1")
      ids.push(row.youngId);
  }
  if (!ids.length) return null;
  // Only inspect the upstream payload for notices that can expire.
  const deadline = notices.length
    ? Prisma.sql`CASE WHEN event."youngId" IN (${Prisma.join(notices)}) THEN event."rawJson" ->> 'publicEndTime' END`
    : Prisma.sql`NULL::text`;
  const rows = await db.$queryRaw<
    {
      youngId: string;
      seriesName: string | null;
      sessionCount: number | null;
      publicEndTime: string | null;
    }[]
  >`
    SELECT event."youngId", parent.name AS "seriesName",
      CASE WHEN event."categoryCode" = '1' THEN (
        SELECT count(*)::int FROM "YoungEvent" child
        WHERE child."seriesParentYoungId" = event."youngId"
      ) END AS "sessionCount",
      ${deadline} AS "publicEndTime"
    FROM "YoungEvent" event
    LEFT JOIN "YoungEvent" parent
      ON parent."youngId" = event."seriesParentYoungId" AND parent."categoryCode" = '1'
    WHERE event."youngId" IN (${Prisma.join(ids)})
  `;
  return new Map(
    rows.map(
      ({ youngId, seriesName, sessionCount, publicEndTime }) =>
        [
          youngId,
          {
            seriesName,
            sessionCount,
            noticeEndAt: noticeDeadline(publicEndTime),
          },
        ] as const,
    ),
  );
}

export const youngStatusSelect = {
  youngId: true,
  category: true,
  categoryCode: true,
  seriesParentYoungId: true,
  status: true,
  activityStatusCode: true,
  signupStatusCode: true,
  requiresSignup: true,
  isActive: true,
  sourceMissing: true,
  startAt: true,
  endAt: true,
  applyStartAt: true,
  applyEndAt: true,
} as const;

type YoungStatusRow = Prisma.YoungEventGetPayload<{
  select: typeof youngStatusSelect;
}>;

/** Use the same time, category and notice facts for status filters and search. */
export async function withYoungStatusFacts<T extends YoungStatusRow>(
  db: Prisma.TransactionClient,
  rows: T[],
) {
  const notices = await readWebEventContext(
    db,
    rows.filter((row) => youngCreditPhase(row)?.inNotice),
  );
  return rows.map(({ startAt, endAt, applyStartAt, applyEndAt, ...row }) => ({
    ...row,
    category: youngWebCategory(row),
    startAt: startAt?.toISOString() ?? null,
    endAt: endAt?.toISOString() ?? null,
    applyStartAt: applyStartAt?.toISOString() ?? null,
    applyEndAt: applyEndAt?.toISOString() ?? null,
    noticeEndAt: notices?.get(row.youngId)?.noticeEndAt ?? null,
  }));
}

export type YoungStatusFilter = {
  order?: string;
  locale: AppLocale;
  copy: YoungListPageCopy["youngEvents"];
  text: string;
};

// Only discard rows that cannot match now or at a later time. In particular
// a reversed interval has no reliable end, and a notice can expire. The
// shared badge calculation makes the final decision on every candidate.
function statusCandidates(
  db: Prisma.TransactionClient,
  { text, copy }: YoungStatusFilter,
  { beforeEnd, credit, matches }: ReturnType<typeof youngStatusMatcher>,
  now: number,
): Prisma.YoungEventWhereInput {
  if (matches(copy.statusClosed)) return {};
  const possible: Prisma.YoungEventWhereInput[] = [];
  if (matches(copy.workspace.sourceMissing))
    possible.push({ sourceMissing: true });
  if (beforeEnd) {
    possible.push(
      { endAt: null },
      { endAt: { gt: new Date(now) } },
      { startAt: { gt: db.youngEvent.fields.endAt } },
    );
  } else {
    // An unfamiliar school label can pass through unchanged.
    possible.push({ status: ilike(text.replaceAll("\\", "\\\\")) });
  }
  if (credit.length) {
    possible.push(
      { activityStatusCode: { in: credit.map(({ code }) => code) } },
      ...credit.map(({ text }) => ({ status: { contains: text } })),
    );
  }
  return { OR: possible };
}

// Filter the ordered candidates before skipping rows. The raw school status
// may differ from the displayed phase, and activity duration uses Shanghai days.
export async function readYoungFilteredPage(
  db: Prisma.TransactionClient,
  {
    where,
    preferred,
    dateOrderBy,
    activityView,
  }: ReturnType<typeof buildYoungEventListQuery>,
  status: YoungStatusFilter | undefined,
  skip: number,
  take: number,
  now = Date.now(),
) {
  const matcher = status?.text
    ? youngStatusMatcher(status.text, status.copy)
    : undefined;
  const groups = preferred
    ? [preferred, { AND: [where, { NOT: preferred }] }]
    : [where];
  const candidates: Prisma.YoungEventWhereInput =
    status && matcher ? statusCandidates(db, status, matcher, now) : {};
  if (status?.order === "soon") candidates.startAt = { gt: new Date(now) };
  if (status?.order === "closing")
    candidates.applyEndAt = { gt: new Date(now) };
  const ids: string[] = [];
  let deadline = Infinity;
  for (const group of groups) {
    let offset = 0;
    let batch = 128;
    while (ids.length < take) {
      const rows = await db.youngEvent.findMany({
        where: { AND: [group, candidates] },
        orderBy: dateOrderBy,
        skip: offset,
        take: batch,
        select: youngStatusSelect,
      });
      const scoped = activityView
        ? rows.filter((event) => matchesYoungEventsView(event, activityView))
        : rows;
      const facts = status ? await withYoungStatusFacts(db, scoped) : [];
      for (const [index, event] of scoped.entries()) {
        if (status) {
          const factsForEvent = facts[index];
          // A skipped or currently excluded row can also enter the next page.
          deadline = Math.min(
            deadline,
            nextYoungEventChange(factsForEvent, now),
          );
          const badge = youngEventStatus(factsForEvent, now, status.copy);
          if (status.order === "closing" && !badge.canRegister) continue;
          if (matcher && !matcher.matches(badge.label)) continue;
        }
        if (skip > 0) {
          skip--;
          continue;
        }
        ids.push(event.youngId);
        if (ids.length === take) break;
      }
      if (rows.length < batch) break;
      offset += rows.length;
      batch = Math.min(batch * 4, 2048);
    }
  }
  recordPublicDataDeadline(deadline);
  return ids;
}
