import { scheduleInvalidateUserCalendarExportCache } from "@/features/calendar/server/calendar-export-invalidation";
import { Prisma } from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import { countedPageSql, type PageRow, selectPageSql } from "@/lib/db/sql-page";
import { recordFavoriteChange } from "@/lib/metrics/account-activity-producer";
import {
  buildPaginatedResponse,
  normalizePagination,
  type PaginationInput,
} from "@/lib/pagination";
import {
  canonicalYoungOrganizationSourceId,
  youngOrganizationSourceId,
} from "../lib/young-organization-filter";
import {
  toYoungEventSummary,
  YOUNG_EVENT_COLUMNS,
  type YoungEventRecord,
} from "./young-event-service";
import { youngEventState } from "./young-notification-state";
import { getYoungOrganizer } from "./young-organizer-service";

export class YoungSubscriptionNotFoundError extends Error {}

export async function lockYoungSubscriptionUser(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
}

export type YoungReminderSettings = {
  remindSignup?: boolean;
  remindDeadline?: boolean;
  remindStart?: boolean;
};

export async function setYoungEventSubscription(
  userId: string,
  youngId: string,
  subscribed: boolean,
  settings: YoungReminderSettings = {},
) {
  const result = await withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    const event = await tx.youngEvent.findUnique({
      where: { youngId },
      include: {
        _count: { select: { subscriptions: { where: { userId } } } },
      },
    });
    if (!event) throw new YoungSubscriptionNotFoundError("Unknown Young event");
    if (!subscribed) {
      const removed = await tx.userYoungEventSubscription.deleteMany({
        where: { userId, youngId },
      });
      recordFavoriteChange("event", "remove", removed.count);
      await tx.youngNotification.deleteMany({
        where: {
          userId,
          youngId,
          readAt: null,
          kind: { not: "organizer_digest" },
        },
      });
      return {
        youngId,
        subscribed: false,
        remindSignup: false,
        remindDeadline: false,
        remindStart: false,
      };
    }
    const row = await tx.userYoungEventSubscription.upsert({
      where: { userId_youngId: { userId, youngId } },
      create: {
        userId,
        youngId,
        observedState: youngEventState(event),
        ...settings,
      },
      update: settings,
    });
    if (!event._count.subscriptions) recordFavoriteChange("event", "add", 1);
    const disabled = [
      ...(!row.remindSignup ? ["signup_open"] : []),
      ...(!row.remindDeadline ? ["signup_deadline"] : []),
      ...(!row.remindStart ? ["event_start"] : []),
    ];
    if (disabled.length)
      await tx.youngNotification.deleteMany({
        where: { userId, youngId, readAt: null, kind: { in: disabled } },
      });
    return {
      youngId,
      subscribed: true,
      remindSignup: row.remindSignup,
      remindDeadline: row.remindDeadline,
      remindStart: row.remindStart,
    };
  });
  scheduleInvalidateUserCalendarExportCache(userId);
  return result;
}

export async function listYoungEventSubscriptions(
  userId: string,
  input: PaginationInput = {},
) {
  type Subscription = YoungEventRecord &
    Required<YoungReminderSettings> & {
      subscribedAt: Date;
    };
  const pagination = normalizePagination(input);
  const orderBy = Prisma.sql`p."createdAt" DESC, p."youngId"`;
  const eligible = Prisma.sql`
    SELECT "youngId","createdAt","remindSignup","remindDeadline","remindStart"
    FROM "UserYoungEventSubscription" WHERE "userId"=${userId}
  `;
  const rows = await withUserDbContext(
    userId,
    (tx) =>
      tx.$queryRaw<PageRow<Subscription, "youngId">[]>`
      ${countedPageSql(eligible, orderBy, pagination)}
      SELECT page_total.total, p."createdAt" AS "subscribedAt", p."remindSignup",
        p."remindDeadline", p."remindStart", ${YOUNG_EVENT_COLUMNS}
      FROM page_total
      LEFT JOIN page_rows p ON true
      LEFT JOIN "YoungEvent" event ON event."youngId"=p."youngId"
      ORDER BY ${orderBy}
    `,
  );
  const data = rows.flatMap((row) =>
    row.youngId === null
      ? []
      : [
          {
            youngId: row.youngId,
            createdAt: row.subscribedAt,
            remindSignup: row.remindSignup,
            remindDeadline: row.remindDeadline,
            remindStart: row.remindStart,
            event: toYoungEventSummary(row),
          },
        ],
  );
  return buildPaginatedResponse(
    data,
    pagination.page,
    pagination.pageSize,
    Number(rows[0].total),
  );
}

export async function getYoungEventSubscription(
  userId: string,
  youngId: string,
) {
  return withUserDbContext(userId, async (tx) => {
    const row = await tx.userYoungEventSubscription.findUnique({
      where: { userId_youngId: { userId, youngId } },
    });
    return {
      youngId,
      subscribed: row != null,
      remindSignup: row?.remindSignup ?? true,
      remindDeadline: row?.remindDeadline ?? true,
      remindStart: row?.remindStart ?? true,
    };
  });
}

export async function setYoungOrganizerSubscription(
  userId: string,
  organizerId: string,
  subscribed: boolean,
) {
  if (youngOrganizationSourceId(organizerId) != null) {
    const sourceId = canonicalYoungOrganizationSourceId(organizerId);
    if (!sourceId)
      throw new YoungSubscriptionNotFoundError("Unknown Young organizer");
    return setSchoolOrganizerFavorite(
      userId,
      organizerId,
      sourceId,
      subscribed,
    );
  }
  return withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    const organizer = await tx.youngOrganizer.findUnique({
      where: { id: organizerId },
      select: { id: true },
    });
    if (!organizer)
      throw new YoungSubscriptionNotFoundError("Unknown Young organizer");
    if (subscribed) {
      const added = await tx.userYoungOrganizerSubscription.createMany({
        data: [{ userId, organizerId }],
        skipDuplicates: true,
      });
      recordFavoriteChange("organizer", "add", added.count);
    } else {
      const removed = await tx.userYoungOrganizerSubscription.deleteMany({
        where: { userId, organizerId },
      });
      recordFavoriteChange("organizer", "remove", removed.count);
      await tx.youngNotification.deleteMany({
        where: { userId, organizerId, readAt: null },
      });
    }
    return { organizerId, subscribed };
  });
}

async function setSchoolOrganizerFavorite(
  userId: string,
  organizerId: string,
  sourceId: string,
  subscribed: boolean,
) {
  const organizer = subscribed ? await getYoungOrganizer(organizerId) : null;
  if (subscribed && organizer?.sourceId !== sourceId)
    throw new YoungSubscriptionNotFoundError("Unknown Young organizer");

  const changed = await withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    if (organizer) {
      const added = await tx.userYoungSchoolOrganizerFavorite.createMany({
        data: [{ userId, sourceId, organizerId, name: organizer.name }],
        skipDuplicates: true,
      });
      recordFavoriteChange("organizer", "add", added.count);
      if (!added.count) {
        await tx.userYoungSchoolOrganizerFavorite.update({
          where: { userId_sourceId: { userId, sourceId } },
          data: { name: organizer.name },
        });
      }
      return true;
    }
    const removed = await tx.userYoungSchoolOrganizerFavorite.deleteMany({
      where: { userId, sourceId },
    });
    recordFavoriteChange("organizer", "remove", removed.count);
    if (removed.count) await removeSchoolOrganizerReason(tx, userId, sourceId);
    return removed.count > 0;
  });
  // A saved organizer stays removable after its public activity disappears.
  if (!changed && !(await getYoungOrganizer(organizerId)))
    throw new YoungSubscriptionNotFoundError("Unknown Young organizer");
  return { organizerId, subscribed };
}

async function removeSchoolOrganizerReason(
  tx: Prisma.TransactionClient,
  userId: string,
  sourceId: string,
) {
  const unreadDigests = await tx.youngNotification.findMany({
    where: {
      userId,
      kind: "organizer_digest",
      readAt: null,
      schoolOrganizerSourceIds: { has: sourceId },
    },
    select: { id: true, schoolOrganizerSourceIds: true },
  });
  if (!unreadDigests.length) return;
  const remainingIds = [
    ...new Set(unreadDigests.flatMap((row) => row.schoolOrganizerSourceIds)),
  ].filter((id) => id !== sourceId);
  const names = remainingIds.length
    ? await tx.$queryRaw<{ sourceId: string; name: string }[]>`
        SELECT f."sourceId", COALESCE(o.name, f.name) AS name
        FROM "UserYoungSchoolOrganizerFavorite" f
        LEFT JOIN "YoungOrganization" o ON o."sourceId" = f."sourceId"
        WHERE f."userId" = ${userId} AND f."sourceId" IN (${Prisma.join(remainingIds)})
        ORDER BY name, f."sourceId"
      `
    : [];
  for (const digest of unreadDigests) {
    const remaining = names.filter((row) =>
      digest.schoolOrganizerSourceIds.includes(row.sourceId),
    );
    const where = { id: digest.id, userId, readAt: null };
    if (remaining.length) {
      await tx.youngNotification.updateMany({
        where,
        data: {
          schoolOrganizerSourceIds: remaining.map((row) => row.sourceId),
          body: [...new Set(remaining.map((row) => row.name))].join(" · "),
        },
      });
    } else {
      await tx.youngNotification.deleteMany({ where });
    }
  }
}

type OrganizerFavorite = {
  organizerId: string;
  sourceId: string | null;
  createdAt: Date;
  name: string;
};

const favoriteOrder = Prisma.sql`p."createdAt" DESC, p."organizerId", p."sourceId"`;

function organizerFavoritesSql(userId: string) {
  return Prisma.sql`
    SELECT f."organizerId", NULL::text AS "sourceId", f."createdAt", o.name
    FROM "UserYoungOrganizerSubscription" f
    JOIN "YoungOrganizer" o ON o.id = f."organizerId"
    WHERE f."userId" = ${userId}
    UNION ALL
    SELECT f."organizerId", f."sourceId", f."createdAt", COALESCE(o.name, f.name) AS name
    FROM "UserYoungSchoolOrganizerFavorite" f
    LEFT JOIN "YoungOrganization" o ON o."sourceId" = f."sourceId"
    WHERE f."userId" = ${userId}
  `;
}

export async function listYoungOrganizerSubscriptions(
  userId: string,
  input: PaginationInput = {},
) {
  const pagination = normalizePagination(input);
  return withUserDbContext(userId, async (tx) => {
    const rows = await tx.$queryRaw<
      PageRow<OrganizerFavorite, "organizerId">[]
    >(selectPageSql(organizerFavoritesSql(userId), favoriteOrder, pagination));
    const data = rows.flatMap((row) => {
      if (row.organizerId === null) return [];
      const { organizerId, createdAt, name } = row;
      return [{ organizerId, createdAt, organizer: { id: organizerId, name } }];
    });
    return buildPaginatedResponse(
      data,
      pagination.page,
      pagination.pageSize,
      Number(rows[0].total),
    );
  });
}

export function readYoungOrganizerFavorites(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  return tx.$queryRaw<OrganizerFavorite[]>`
    SELECT p.* FROM (${organizerFavoritesSql(userId)}) p ORDER BY ${favoriteOrder}
  `;
}

export async function getYoungOrganizerSubscription(
  userId: string,
  organizerId: string,
) {
  const sourceId = canonicalYoungOrganizationSourceId(organizerId);
  if (sourceId) {
    const row = await withUserDbContext(userId, (tx) =>
      tx.userYoungSchoolOrganizerFavorite.findUnique({
        where: { userId_sourceId: { userId, sourceId } },
        select: { organizerId: true },
      }),
    );
    return { organizerId, subscribed: row != null };
  }
  const row = await withUserDbContext(userId, (tx) =>
    tx.userYoungOrganizerSubscription.findUnique({
      where: { userId_organizerId: { userId, organizerId } },
      select: { organizerId: true },
    }),
  );
  return { organizerId, subscribed: row != null };
}
