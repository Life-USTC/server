import { Prisma } from "@/generated/prisma/client";
import { withUserDbReadSnapshot } from "@/lib/db/prisma";
import { type PageRow, selectPageSql } from "@/lib/db/sql-page";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";
import type { YoungEventRecord } from "./young-event-service";
import {
  schoolMembershipSources,
  schoolMembershipsSql,
} from "./young-organization-query";
import {
  favoriteOrder,
  organizerFavoritesSql,
} from "./young-organizer-favorite-query";
import type { YoungReminderSettings } from "./young-subscription-service";

type Activity = Pick<
  YoungEventRecord,
  "youngId" | "name" | "startAt" | "location"
> & {
  organizerNames: string[];
  directFavorite: Required<YoungReminderSettings> | null;
};

type Organizer = { organizerId: string; name: string; hasDetail: boolean };

const eventOrder = Prisma.sql`p."isActive" DESC, p."startAt" DESC NULLS LAST, p."youngId"`;

// Join each source to the owner's favorites before combining roles. This
// lets sparse favorites use both the member and department indexes.
const schoolReasons = Prisma.join(
  schoolMembershipSources.map(
    (source) => Prisma.sql`
      SELECT m."eventId" AS id, f.name FROM favorites f
      JOIN (${source}) m ON m."sourceId" = f."sourceId"
    `,
  ),
  " UNION ALL ",
);

export async function listTrackedEvents(
  userId: string,
  eventPage: number,
  search: string,
) {
  const events = normalizePagination({ page: eventPage });
  const term = search
    ? Prisma.sql`WHERE strpos(lower(e.name),lower(${search}))>0 OR strpos(lower(e.organizer),lower(${search}))>0
    OR strpos(lower(e.location),lower(${search}))>0 OR EXISTS (SELECT FROM reasons reason WHERE reason.id=e.id AND strpos(lower(reason.name),lower(${search}))>0)`
    : Prisma.empty;
  const favorites = organizerFavoritesSql(userId);
  return withUserDbReadSnapshot(userId, async (tx) => {
    const rows = await tx.$queryRaw<PageRow<Activity, "youngId">[]>`
      WITH favorites AS (${favorites}),
      -- Inline the same matches for inclusion and display. Only the final
      -- page needs to collect the distinct names for each event.
      reasons AS NOT MATERIALIZED (
        SELECT e.id, f.name FROM favorites f
        JOIN "YoungEvent" e ON e."organizerId" = f."organizerId"
        WHERE f."sourceId" IS NULL
        UNION ALL
        ${schoolReasons}
      ), events AS MATERIALIZED (
        SELECT e.id, e."youngId", e."isActive", e."startAt"
        FROM (
          SELECT id FROM reasons
          UNION
          SELECT e.id FROM "UserYoungEventSubscription" s
          JOIN "YoungEvent" e ON e."youngId" = s."youngId"
          WHERE s."userId" = ${userId}
        ) matched JOIN "YoungEvent" e USING (id) ${term}
      )
      SELECT p.total, p."youngId", e.name, p."startAt", e.location,
        ARRAY(SELECT DISTINCT r.name FROM reasons r WHERE r.id = p.id) AS "organizerNames",
        CASE WHEN s."youngId" IS NOT NULL THEN jsonb_build_object(
          'remindSignup', s."remindSignup", 'remindDeadline', s."remindDeadline", 'remindStart', s."remindStart"
        ) END AS "directFavorite"
      FROM (${selectPageSql(Prisma.sql`SELECT * FROM events`, eventOrder, events)}) p
      LEFT JOIN "YoungEvent" e ON e.id = p.id
      LEFT JOIN "UserYoungEventSubscription" s
        ON s."youngId" = p."youngId" AND s."userId" = ${userId}
      ORDER BY ${eventOrder}
    `;

    return buildPaginatedResponse(
      rows.flatMap((row) => {
        if (row.youngId === null) return [];
        const {
          youngId,
          name,
          startAt,
          location,
          organizerNames,
          directFavorite,
        } = row;
        return [
          {
            youngId,
            name,
            startAt: startAt ? formatShanghaiTimestamp(startAt) : null,
            location,
            organizerNames: organizerNames.sort(),
            directFavorite,
          },
        ];
      }),
      events.page,
      events.pageSize,
      Number(rows[0].total),
    );
  });
}

export async function listFollowedOrganizers(
  userId: string,
  page: number,
  search: string,
) {
  const organizers = normalizePagination({ page });
  const all = organizerFavoritesSql(userId);
  const favorites = search
    ? Prisma.sql`SELECT * FROM (${all}) f WHERE strpos(lower(f.name),lower(${search})) > 0`
    : all;
  return withUserDbReadSnapshot(userId, async (tx) => {
    const managed = await tx.$queryRaw<PageRow<Organizer, "organizerId">[]>`
      SELECT p.total, p."organizerId", p.name,
        p."sourceId" IS NULL OR EXISTS (
          SELECT FROM (${schoolMembershipsSql}) m WHERE m."sourceId" = p."sourceId"
        ) AS "hasDetail"
      FROM (${selectPageSql(favorites, favoriteOrder, organizers)}) p
      ORDER BY ${favoriteOrder}
    `;

    return buildPaginatedResponse(
      managed.flatMap((row) => {
        if (row.organizerId === null) return [];
        const { organizerId, name, hasDetail } = row;
        return [{ organizerId, name, hasDetail }];
      }),
      organizers.page,
      organizers.pageSize,
      Number(managed[0].total),
    );
  });
}
