import {
  PUBLICATION_SOURCE_ORGANIZATION_LEVELS,
  type PublicationSourceOrganizationLevel,
} from "@/features/publications/lib/publication-source-levels";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { observeDatabaseOperation } from "@/lib/metrics/database-operation";
import { publicPublicationWhereSql } from "./publication-public-visibility";

/**
 * A registered source as the public directory shows it (issue #1069).
 *
 * `hosts` is the source's allowed-host list — the hostnames its canonical
 * URLs must live under — which is what makes a source identifiable to a
 * reader. Blocked hosts, seed URLs and crawler tuning stay internal.
 */
export type PublicPublicationSourceSummary = {
  id: string;
  name: string;
  organizationLevel: PublicationSourceOrganizationLevel;
  hosts: string[];
  publicationCount: number;
  lastPublishedAt: Date | null;
};

export type PublicPublicationSourceGroup = {
  organizationLevel: PublicationSourceOrganizationLevel;
  sourceCount: number;
  publicationCount: number;
  sources: PublicPublicationSourceSummary[];
};

export type PublicPublicationSourceDirectory = {
  groups: PublicPublicationSourceGroup[];
  totals: {
    sourceCount: number;
    publicationCount: number;
  };
};

/** A selectable source for the list page's filter. */
export type PublicPublicationSourceOption = {
  id: string;
  name: string;
  organizationLevel: PublicationSourceOrganizationLevel;
};

/**
 * The sources the list page offers as filter options.
 *
 * Deliberately a plain registry read with no publication aggregate: this runs
 * on every /news render, and the directory page already owns the per-source
 * counts. Same visibility rule as the directory, so a source can be picked
 * from either place.
 */
export async function listPublicationSourceOptions(): Promise<
  PublicPublicationSourceOption[]
> {
  return prisma.publicationSource.findMany({
    where: { enabled: true, discoveryOnly: false },
    select: { id: true, name: true, organizationLevel: true },
    orderBy: [{ organizationLevel: "asc" }, { name: "asc" }],
  });
}

/**
 * The public source registry, grouped by organization level.
 *
 * Only enabled sources are listed, and discovery-only sources are excluded
 * because ingestion refuses their items outright — they can never have a
 * readable article, so listing them would show a permanent zero. An enabled
 * source with no published article yet is still listed: the directory is the
 * registry, not a leaderboard.
 *
 * The database maintains candidate counts per source. One statement checks
 * current revision visibility and the latest readable date in that snapshot.
 */
export async function listPublicationSourceDirectory(
  type?: "news" | "notice",
): Promise<PublicPublicationSourceDirectory> {
  type DirectoryRow = Omit<
    PublicPublicationSourceSummary,
    "publicationCount"
  > & {
    publicationCount: bigint;
  };
  const count =
    type === "news" ? Prisma.sql`c.news` : Prisma.sql`c.total - c.news`;
  const query = type
    ? Prisma.sql`
      SELECT s.id, s.name, s."organizationLevel", s."allowedHosts" AS hosts,
             coalesce(${count}, 0) AS "publicationCount",
             latest."publishedAt" AS "lastPublishedAt"
      FROM "PublicationSource" s
      LEFT JOIN public.visible_publication_counts() c ON c."sourceId" = s.id
      LEFT JOIN LATERAL (
        SELECT p."publishedAt"
        FROM "Publication" p
        JOIN "PublicationRevision" cr ON cr.id = p."currentRevisionId"
        WHERE ${count} > 0 AND p."sourceId" = s.id AND p."publishedAt" IS NOT NULL
          AND public.publication_candidate(p."publicationType", p."deletedAt", p."currentRevisionId")
          AND ${publicPublicationWhereSql({ type })}
        ORDER BY p."publishedAt" DESC LIMIT 1
      ) latest ON true
      WHERE s.enabled AND NOT s."discoveryOnly"`
    : Prisma.sql`SELECT * FROM public.publication_source_directory()`;
  const sources = await observeDatabaseOperation("publications.sources", () =>
    prisma.$queryRaw<DirectoryRow[]>(query),
  );

  const byLevel = new Map<
    PublicationSourceOrganizationLevel,
    PublicPublicationSourceSummary[]
  >();
  for (const source of sources) {
    const summary = {
      ...source,
      publicationCount: Number(source.publicationCount),
    };
    const bucket = byLevel.get(summary.organizationLevel);
    if (bucket) bucket.push(summary);
    else byLevel.set(summary.organizationLevel, [summary]);
  }

  // Ordered by the enum's declaration order (university first), which is the
  // directory's display order; a level with no registered source is omitted
  // rather than rendered as an empty group.
  const groups = PUBLICATION_SOURCE_ORGANIZATION_LEVELS.flatMap((level) => {
    const bucket = byLevel.get(level);
    if (!bucket || bucket.length === 0) return [];
    bucket.sort(
      (left, right) =>
        right.publicationCount - left.publicationCount ||
        left.name.localeCompare(right.name, "zh-Hans-CN") ||
        left.id.localeCompare(right.id),
    );
    return [
      {
        organizationLevel: level,
        sourceCount: bucket.length,
        publicationCount: bucket.reduce(
          (total, source) => total + source.publicationCount,
          0,
        ),
        sources: bucket,
      } satisfies PublicPublicationSourceGroup,
    ];
  });

  return {
    groups,
    totals: {
      sourceCount: sources.length,
      publicationCount: groups.reduce(
        (total, group) => total + group.publicationCount,
        0,
      ),
    },
  };
}
