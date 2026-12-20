import { Prisma } from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import {
  toYoungEventSummary,
  YOUNG_EVENT_COLUMNS,
  type YoungEventRecord,
} from "./young-event-service";

export async function listSubscribedYoungCalendarEvents(
  userId: string,
  from: Date,
  to: Date,
  inclusive: boolean,
) {
  const end = inclusive
    ? Prisma.sql`event."startAt" <= ${to}`
    : Prisma.sql`event."startAt" < ${to}`;
  const rows = await withUserDbContext(
    userId,
    (tx) =>
      tx.$queryRaw<YoungEventRecord[]>`
      SELECT ${YOUNG_EVENT_COLUMNS}
      FROM "UserYoungEventSubscription" saved
      JOIN "YoungEvent" event ON event."youngId"=saved."youngId"
      WHERE saved."userId"=${userId} AND ${end}
        AND (event."endAt">${from} OR (event."endAt" IS NULL AND event."startAt">=${from}))
      ORDER BY event."startAt", event."youngId"
    `,
  );
  return rows.map((event) => {
    const payload = toYoungEventSummary(event);
    return {
      type: "young_event" as const,
      at: payload.startAt,
      filterStart: event.startAt,
      filterEnd: event.endAt,
      sortKey: event.startAt?.getTime() ?? Number.MAX_SAFE_INTEGER,
      conflictIntervals: payload.conflictIntervals,
      payload,
    };
  });
}
