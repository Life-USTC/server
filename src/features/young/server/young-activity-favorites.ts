import { noticeActivityId } from "@/features/activities/lib/activity";
import type { CampusPeriod } from "@/features/agent/lib/timeline";
import { currentItemsSql } from "@/features/agent/server/items";
import { Prisma } from "@/generated/prisma/client";
import { withUserDbReadSnapshot } from "@/lib/db/prisma";
import {
  buildSqlPageResponse,
  type PageRow,
  selectPageSql,
} from "@/lib/db/sql-page";
import { normalizePagination } from "@/lib/pagination";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";
import type { YoungEventRecord } from "./young-event-service";
import { schoolMembershipSources } from "./young-organization-query";
import {
  favoriteOrder,
  organizerFavoritesSql,
  organizerHasDetailSql,
} from "./young-organizer-favorite-query";

type Activity = Pick<
  YoungEventRecord,
  "youngId" | "name" | "startAt" | "location"
> & {
  organizerNames: string[];
  directFavorite: boolean;
};

type TrackedActivityRow = Activity &
  CampusPeriod & {
    activityId: string;
    occurrence: string | null;
  };

type Organizer = { organizerId: string; name: string; hasDetail: boolean };

const eventOrder = Prisma.sql`p."isActive" DESC NULLS LAST, p."startAt" DESC NULLS LAST, p."activityId"`;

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
  includeOrganizers: boolean,
) {
  const events = normalizePagination({ page: eventPage });
  const term = search
    ? Prisma.sql`WHERE strpos(lower(e.name),lower(${search}))>0 OR strpos(lower(e.organizer),lower(${search}))>0
    OR strpos(lower(e.location),lower(${search}))>0 OR EXISTS (SELECT FROM reasons reason WHERE reason.id=e.id AND strpos(lower(reason.name),lower(${search}))>0)`
    : Prisma.empty;
  const itemTerm = search
    ? Prisma.sql`AND strpos(lower(concat_ws(' ', i.title, array_to_string(i.locations, ' '), i.source)),lower(${search}))>0`
    : Prisma.empty;
  const watched = currentItemsSql(Prisma.sql`ci.occurrence IN (
    SELECT occurrence FROM "UserCampusWatch" WHERE "userId"=${userId}
  )`);
  const favorites = organizerFavoritesSql(userId);
  return withUserDbReadSnapshot(userId, async (tx) => {
    const rows = await tx.$queryRaw<
      PageRow<TrackedActivityRow, "activityId">[]
    >`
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
        SELECT e.id, e."youngId" AS "activityId", e."isActive", e."startAt",
          NULL::text AS occurrence
        FROM (
          ${includeOrganizers ? Prisma.sql`SELECT id FROM reasons UNION` : Prisma.empty}
          SELECT e.id FROM "UserYoungEventSubscription" s
          JOIN "YoungEvent" e ON e."youngId" = s."youngId"
          WHERE s."userId" = ${userId}
        ) matched JOIN "YoungEvent" e USING (id) ${term}
      ), items AS MATERIALIZED (
        SELECT i.* FROM (${watched}) i
        WHERE kind='activity' AND "youngId" IS NULL AND occurrence NOT LIKE 'young:%' ${itemTerm}
      ), activities AS (
        SELECT * FROM events
        UNION ALL
        SELECT NULL::int, ${noticeActivityId("")}||occurrence,
          change NOT IN ('cancelled','resolved') AND COALESCE(
            "endsAt",
            date_trunc('day', "startsAt"+interval '8 hours') + interval '16 hours'
          )>${new Date()}, "startsAt", occurrence
        FROM items
      )
      SELECT p.total, p."activityId", p.occurrence, e."youngId",
        coalesce(e.name, i.title) AS name,
        p."startAt", coalesce(e.location, nullif(array_to_string(i.locations, ' · '),'')) AS location,
        i."startsAt", i."endsAt", i."startDay", i."endDay",
        ARRAY(SELECT DISTINCT r.name FROM reasons r WHERE r.id = p.id) AS "organizerNames",
        s."youngId" IS NOT NULL AS "directFavorite"
      FROM (${selectPageSql(Prisma.sql`SELECT * FROM activities`, eventOrder, events)}) p
      LEFT JOIN "YoungEvent" e ON e.id = p.id
      LEFT JOIN items i ON i.occurrence = p.occurrence
      LEFT JOIN "UserYoungEventSubscription" s
        ON s."youngId" = e."youngId" AND s."userId" = ${userId}
      ORDER BY ${eventOrder}
    `;

    return buildSqlPageResponse(rows, "activityId", events, (row) =>
      row.occurrence
        ? {
            source: "notice" as const,
            activityId: row.activityId,
            name: row.name,
            location: row.location,
            startsAt: row.startsAt,
            endsAt: row.endsAt,
            startDay: row.startDay,
            endDay: row.endDay,
          }
        : {
            source: "young" as const,
            activityId: row.activityId,
            name: row.name,
            location: row.location,
            startAt: row.startAt ? formatShanghaiTimestamp(row.startAt) : null,
            youngId: row.activityId,
            organizerNames: row.organizerNames.sort(),
            directFavorite: row.directFavorite,
          },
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
    ? Prisma.sql`SELECT * FROM (${all}) f WHERE f."organizerId" = ${search} OR strpos(lower(f.name),lower(${search})) > 0`
    : all;
  return withUserDbReadSnapshot(userId, async (tx) => {
    const managed = await tx.$queryRaw<PageRow<Organizer, "organizerId">[]>`
      SELECT p.total, p."organizerId", p.name,
        ${organizerHasDetailSql("p")} AS "hasDetail"
      FROM (${selectPageSql(favorites, favoriteOrder, organizers)}) p
      ORDER BY ${favoriteOrder}
    `;

    return buildSqlPageResponse(
      managed,
      "organizerId",
      organizers,
      (row) => row,
    );
  });
}
