import { publicationLocations } from "@/features/campus-map/server/publication-locations";
import type { PrismaClient } from "@/generated/prisma/client";
import { getCloudflareR2PublicationsBucket } from "@/lib/ports/runtime";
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
  const links = await db.publicationObjectLink.findMany({
    where: {
      role: "body_markdown",
      object: {
        kind: "body_markdown",
        status: { in: ["linked", "verified"] },
        size: { lte: 32 * 1024 * 1024 },
      },
      revision: {
        currentFor: publicPublicationWhere(),
        analysis: { version, markdownIndexed: false },
        OR: [{ bodyText: null }, { bodyText: "" }],
      },
    },
    select: {
      revisionId: true,
      revision: { select: { title: true, summary: true } },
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
    take: 16,
    orderBy: { id: "asc" },
  });
  for (const { revisionId, revision, object } of links) {
    if (object.r2Key !== publicationObjectKey(object.kind, object.sha256))
      continue;
    const text = await readVerifiedPublicationBody(bucket, object);
    if (text === null) continue;
    await db.publicationAnalysis.updateMany({
      where: { revisionId, version, markdownIndexed: false },
      data: { ...destinations(revision, text), markdownIndexed: true },
    });
  }
}
