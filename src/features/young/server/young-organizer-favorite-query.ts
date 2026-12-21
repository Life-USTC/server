import { Prisma } from "@/generated/prisma/client";
import { schoolMembershipsSql } from "./young-organization-query";

export function organizerHasDetailSql(alias: "p" | "b") {
  const source =
    alias === "p" ? Prisma.sql`p."sourceId"` : Prisma.sql`b."sourceId"`;
  return Prisma.sql`(${source} IS NULL OR EXISTS (
    SELECT FROM (${schoolMembershipsSql}) m WHERE m."sourceId" = ${source}
  ))`;
}

export type OrganizerFavorite = {
  organizerId: string;
  sourceId: string | null;
  createdAt: Date;
  name: string;
};

export const favoriteOrder = Prisma.sql`p."createdAt" DESC, p."organizerId", p."sourceId"`;

export function organizerFavoritesSql(userId: string) {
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
