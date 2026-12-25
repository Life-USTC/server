import { destination } from "@/features/campus-map/server/locations";
import { CATALOG_PAGE_SIZE } from "@/features/catalog/server/catalog-page-constants";
import { listPublicationHeadlines } from "@/features/publications/server/publication-public-read-service";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  canonicalYoungOrganizationSourceId,
  youngOrganizationFilter,
  youngOrganizerHref,
} from "../lib/young-organization-filter";
import { schoolMembershipsSql } from "./young-organization-query";

// Both directions use the same identity decision. A reviewed exclusion, a
// conflicting alias or a duplicate organization name must not create a link.
async function publicationLinks(
  scope: { sources: string[] } | { school: string },
) {
  const sourceFilter =
    "sources" in scope
      ? Prisma.sql`WHERE s.id = ANY(${scope.sources})`
      : Prisma.empty;
  const schoolFilter =
    "school" in scope
      ? Prisma.sql`AND link.school = ${scope.school}`
      : Prisma.empty;
  return prisma.$queryRaw<{ source: string; school: string }[]>`
    WITH candidates AS (
      SELECT s.id, s.name, s.aliases, s."organizationLevel"
      FROM "PublicationSource" s
      ${sourceFilter}
    ), resolved AS (
      SELECT s.id AS source, reviewed."organizationSourceId" AS school
      FROM candidates s JOIN "YoungPublicationLink" reviewed ON reviewed."sourceId" = s.id
      UNION ALL
      SELECT s.id, min(o."sourceId")
      FROM candidates s
      CROSS JOIN LATERAL unnest(array_prepend(s.name, s.aliases)) AS labels(label)
      JOIN "YoungOrganization" o ON o.name = labels.label
      WHERE s."organizationLevel" <> 'university'
        AND length(btrim(o.name)) >= 3 AND o.name <> o."sourceId"
        AND NOT EXISTS (SELECT FROM "YoungPublicationLink" reviewed WHERE reviewed."sourceId" = s.id)
      GROUP BY s.id HAVING count(DISTINCT o."sourceId") = 1
    )
    SELECT link.source, link.school FROM resolved link
    WHERE link.school IS NOT NULL ${schoolFilter}
      AND EXISTS (SELECT FROM (${schoolMembershipsSql}) m WHERE m."sourceId" = link.school)
  `;
}

export async function publicationOrganizerHrefs(sources: string[]) {
  const links = sources.length ? await publicationLinks({ sources }) : [];
  return new Map(
    links.map(({ source, school }) => [
      source,
      youngOrganizerHref(youngOrganizationFilter(school)),
    ]),
  );
}

export async function organizerProfile(id: string) {
  const school = canonicalYoungOrganizationSourceId(id);
  if (!school) return null;
  const [links, places] = await Promise.all([
    publicationLinks({ school }),
    prisma.youngOrganizationPlace.findMany({
      where: { organizationSourceId: school },
      select: {
        placeKey: true,
        detail: true,
        place: { select: { name: true } },
      },
      orderBy: [{ placeKey: "asc" }, { detail: "asc" }],
    }),
  ]);
  const sources = links.map((link) => link.source);
  const stories = sources.length
    ? await listPublicationHeadlines(CATALOG_PAGE_SIZE, sources)
    : [];
  return {
    places: places.map((p) => ({ ...p, target: destination(p.placeKey) })),
    stories,
  };
}
