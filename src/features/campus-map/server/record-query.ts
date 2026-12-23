import { publicPublicationWhereSql } from "@/features/publications/server/publication-public-visibility";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { clean, publicationTerms } from "../engine/room-code.js";
import { eventMapVersion } from "./event-index";
import { locationTerms } from "./locations";

export const pageSize = 40;

// Use the same punctuation rules as map search. Short event addresses arrive
// from an external importer, so the shared resolver checks candidates again.
function matches(text: Prisma.Sql, terms: string[]) {
  const patterns = [...new Set(terms.map(clean).filter(Boolean))].map(
    (term) => `%${term.replace(/[\\%_]/g, "\\$&")}%`,
  );
  if (!patterns.length) return Prisma.sql`FALSE`;
  return Prisma.sql`regexp_replace(upper(normalize(${text}, NFKC)), '[[:space:]·.、(),|#‐‑–—-]+', '', 'g') LIKE ANY (${patterns}::text[])`;
}

export async function recordCandidates(
  query: string,
  places: string[],
  offset: number,
) {
  const event = query
    ? matches(Prisma.sql`e.name`, [query])
    : Prisma.sql`((e."mapVersion" >= ${eventMapVersion} AND e."mapPlaceIds" && ${places}::text[])
      OR (e."mapVersion" < ${eventMapVersion} AND ${matches(
        Prisma.sql`concat_ws(' ', e.location, jsonb_path_query_array(e.places, '$[*].placeInfo')::text)`,
        places.flatMap(locationTerms),
      )}))`;
  const publication = places.length
    ? Prisma.sql`a."placeIds" && ${places}::text[]`
    : matches(
        Prisma.sql`concat_ws(' ', cr.title, CASE WHEN cr."publicationType"='news' THEN '新闻' ELSE '通知' END, array_to_string(a."roomCodes",' '))`,
        publicationTerms(query),
      );
  const [eventRows, publicationRows] = await Promise.all([
    prisma.$queryRaw<{ id: number }[]>`
      SELECT e.id FROM "YoungEvent" e
      WHERE e."startAt" IS NOT NULL AND ${event}
      ORDER BY e."updatedAtUpstream" DESC NULLS LAST, e.id DESC
      LIMIT ${pageSize + 1} OFFSET ${offset}`,
    prisma.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM "Publication" p
      JOIN "PublicationRevision" cr ON cr.id=p."currentRevisionId"
      JOIN "PublicationAnalysis" a ON a."revisionId"=cr.id
      JOIN "PublicationSource" s ON s.id=p."sourceId"
      WHERE ${publicPublicationWhereSql()} AND cardinality(a."placeIds")>0 AND ${publication}
      ORDER BY p."publishedDateShanghai" DESC, p.id DESC
      LIMIT ${pageSize + 1} OFFSET ${offset}`,
  ]);
  return {
    events: eventRows.slice(0, pageSize).map((row) => row.id),
    publications: publicationRows.slice(0, pageSize).map((row) => row.id),
    more: eventRows.length > pageSize || publicationRows.length > pageSize,
  };
}
