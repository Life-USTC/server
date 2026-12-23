import { publicationLocations } from "@/features/campus-map/server/publication-locations";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  getCloudflarePublicCacheNamespace,
  getCloudflareR2PublicationsBucket,
} from "@/lib/ports/runtime";
import { readVerifiedPublicationBody } from "./publication-body-storage";
import { publicationObjectKey } from "./publication-ingestion-keys";
import { publicPublicationWhere } from "./publication-public-visibility";

export function destinations(
  item: {
    title: string | null;
    summary?: string | null;
    bodyText?: string | null;
  },
  bodyMarkdown?: string,
) {
  const links = publicationLocations({
    title: item.title,
    summary: item.summary ?? null,
    bodyText: item.bodyText ?? null,
    bodyMarkdown,
  });
  return {
    hasBodyText: !!item.bodyText?.trim(),
    placeIds: [...new Set(links.map((link) => link.id))],
    roomCodes: links.flatMap((link) => (link.room ? [link.room] : [])),
  };
}

// Markdown objects can be verified after the ingestion transaction commits.
// Read them once on the scheduled worker, never during a map request.
export async function indexMarkdownDestinations(
  db: PrismaClient,
  version: number,
) {
  const bucket = getCloudflareR2PublicationsBucket();
  if (!bucket) return;
  const cache = getCloudflarePublicCacheNamespace();
  const key = `publication-markdown-map:v${version}`;
  const after = await cache
    ?.get<string>(key, { type: "json" })
    .catch(() => null);
  const eligible = {
    role: "body_markdown",
    object: { kind: "body_markdown", status: { in: ["linked", "verified"] } },
  } satisfies Prisma.PublicationObjectLinkWhereInput;
  const batch = await db.publicationAnalysis.findMany({
    where: {
      version,
      markdownIndexed: false,
      revisionId: after ? { gt: after } : undefined,
      revision: {
        currentFor: publicPublicationWhere(),
        objectLinks: { some: eligible },
      },
    },
    select: {
      revisionId: true,
      revision: {
        select: {
          title: true,
          summary: true,
          objectLinks: {
            where: eligible,
            orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
            select: {
              object: {
                select: {
                  kind: true,
                  r2Key: true,
                  sha256: true,
                  contentType: true,
                  size: true,
                },
              },
            },
          },
        },
      },
    },
    take: 16,
    orderBy: { revisionId: "asc" },
  });
  // Rotate past missing objects. They remain eligible on the next sweep.
  if (batch.length === 16)
    await cache
      ?.put(key, JSON.stringify(batch[15].revisionId), { expirationTtl: 3600 })
      .catch(() => undefined);
  else if (after) await cache?.delete(key).catch(() => undefined);
  for (const { revisionId, revision } of batch) {
    const object = revision.objectLinks.find(
      ({ object: o }) => o.r2Key === publicationObjectKey(o.kind, o.sha256),
    )?.object;
    if (!object || object.size > 32 * 1024 * 1024) continue;
    const text = await readVerifiedPublicationBody(bucket, object).catch(
      () => null,
    );
    if (text === null) continue;
    const { placeIds, roomCodes } = destinations(revision, text);
    await db.publicationAnalysis.updateMany({
      where: { revisionId, version, markdownIndexed: false },
      data: { placeIds, roomCodes, markdownIndexed: true },
    });
  }
}
