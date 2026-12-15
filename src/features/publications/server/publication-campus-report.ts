import { PUBLICATION_SOURCE_UNIVERSITY_LEVEL } from "@/features/publications/lib/publication-source-levels";
import { prisma } from "@/lib/db/prisma";
import {
  type PublicPublicationDetail,
  publicPublicationSqlPredicates,
} from "./publication-public-read-service";

const MATCH_LENGTH = 32;
const MAX_CANDIDATES = 8;

function compact(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function matchesExcerpt(body: string, headline: string, excerpts: string[][]) {
  const text = compact(body);
  if (Array.from(text).length < 220) return false;
  const paragraphs = text.split(headline);
  return excerpts.some((excerpt) => {
    for (let i = 0; i + MATCH_LENGTH <= excerpt.length; i++) {
      const phrase = excerpt.slice(i, i + MATCH_LENGTH).join("");
      if (paragraphs.some((part) => part.includes(phrase))) return true;
    }
    return false;
  });
}

// A separately dated report is a reading suggestion on the web detail only.
// Never turn it into a reprint, a body replacement or a public API field.
export async function findCampusReport(
  article: PublicPublicationDetail,
  summary: string,
) {
  if (!article.revision.publishedAt || !summary) return null;
  const headline = compact(article.revision.title);
  if (Array.from(headline).length < 12) return null;
  const excerpts = Array.from(compact(summary))
    .slice(0, 128)
    .join("")
    .split(headline)
    .map((part) => Array.from(part))
    .filter((part) => part.length >= MATCH_LENGTH);
  if (!excerpts.length) return null;

  const { publication, revision } = publicPublicationSqlPredicates();
  // Use the same stored title key and Shanghai dates as the reprint index.
  // The extra row detects overflow without picking a winner from a subset.
  const rows = await prisma.$queryRaw<
    {
      url: string;
      source: string;
      publishedAt: Date;
      day: string;
      body: string;
      complete: boolean;
    }[]
  >`
    WITH candidates AS (
      SELECT p.id, p."canonicalUrl" AS url, s.name AS source, p."publishedAt",
             p."publishedDateShanghai"::text AS day, p."lastSeenAt",
             s."organizationLevel"::text = ${PUBLICATION_SOURCE_UNIVERSITY_LEVEL} AS "isUniversity",
             left(cr."bodyText", 4096) AS body, octet_length(cr."bodyText") AS bytes
      FROM "Publication" w
      JOIN "Publication" p ON p."normalizedTitle" = w."normalizedTitle"
        AND p."publishedDateShanghai" BETWEEN w."publishedDateShanghai" - 7
                                        AND w."publishedDateShanghai" + 7
        AND p."publishedDateShanghai" <> w."publishedDateShanghai"
      JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
      JOIN "PublicationSource" s ON s.id = p."sourceId"
      WHERE w.id = ${article.id} AND w."currentRevisionId" = ${article.revision.id}
        AND ${publication} AND ${revision}
        AND s.enabled AND NOT s."discoveryOnly" AND s."organizationLevel" <> 'wechat'
        AND p."publishedAt" IS NOT NULL AND cr."bodyText" IS NOT NULL
      LIMIT ${MAX_CANDIDATES + 1}
    )
    SELECT url, source, "publishedAt", day, body, octet_length(body) = bytes AS complete
    FROM candidates
    ORDER BY "isUniversity" DESC, "lastSeenAt" DESC, id ASC
  `;
  if (rows.length > MAX_CANDIDATES) return null;
  const matches = rows.filter(({ url, body }) => {
    const link = URL.parse(url);
    return (
      link?.protocol === "https:" &&
      link.hostname.endsWith(".ustc.edu.cn") &&
      !link.username &&
      !link.password &&
      !link.port &&
      link.pathname !== "/" &&
      !link.search &&
      !link.hash &&
      matchesExcerpt(body, headline, excerpts)
    );
  });
  const first = matches[0];
  if (!first) return null;
  // Use the folded-list ordering only for exact same-day copies. A common
  // prefix or even a punctuation-only difference cannot prove equivalence.
  if (
    matches.length > 1 &&
    matches.some(
      (copy) =>
        !copy.complete || copy.day !== first.day || copy.body !== first.body,
    )
  ) {
    return null;
  }
  const { url, source, publishedAt } = first;
  return { url, source, publishedAt };
}
