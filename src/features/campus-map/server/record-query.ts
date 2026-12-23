import { publicPublicationWhereSql } from "@/features/publications/server/publication-public-visibility";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { locationTerms } from "./locations";

export const pageSize = 40;

// Select candidates before pagination. The shared resolver still decides
// whether a name or room reference is unambiguous.
export async function recordCandidates(
  query: string,
  places: string[],
  offset: number,
) {
  const terms = query ? [query] : places.flatMap(locationTerms);
  const patterns = Array.from(
    new Set(
      terms
        .map((term) =>
          term
            .normalize("NFKC")
            .toUpperCase()
            .replace(/[\s·‐‑–—-]+/g, "")
            .replace(/[\\%_]/g, "\\$&"),
        )
        .filter(Boolean),
    ),
    (term) => `%${term}%`,
  );
  if (!patterns.length) return { events: [], publications: [], more: false };
  const matches = (text: Prisma.Sql) =>
    Prisma.sql`regexp_replace(upper(normalize(${text}, NFKC)), '[[:space:]·‐‑–—-]+', '', 'g') LIKE ANY (${patterns}::text[])`;
  const events = query
    ? Prisma.sql`e.name`
    : Prisma.sql`concat_ws(' ', e.location, e.places::text)`;
  const publication = query
    ? Prisma.sql`cr.title`
    : Prisma.sql`concat_ws(' ', cr.title, cr.summary, cr."bodyText")`;
  const [eventRows, publicationRows] = await Promise.all([
    prisma.$queryRaw<{ id: number }[]>`
      SELECT e.id FROM "YoungEvent" e
      WHERE e."startAt" IS NOT NULL AND ${matches(events)}
      ORDER BY e."updatedAtUpstream" DESC NULLS LAST, e.id DESC
      LIMIT ${pageSize + 1} OFFSET ${offset}`,
    prisma.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM "Publication" p
      JOIN "PublicationRevision" cr ON cr.id=p."currentRevisionId"
      JOIN "PublicationSource" s ON s.id=p."sourceId"
      WHERE ${publicPublicationWhereSql()} AND ${matches(publication)}
      ORDER BY p."publishedDateShanghai" DESC, p.id DESC
      LIMIT ${pageSize + 1} OFFSET ${offset}`,
  ]);
  return {
    events: eventRows.slice(0, pageSize).map((row) => row.id),
    publications: publicationRows.slice(0, pageSize).map((row) => row.id),
    more: eventRows.length > pageSize || publicationRows.length > pageSize,
  };
}
