import {
  getPublicPublicationById,
  searchPublicationHeadlines,
} from "@/features/publications/server/publication-public-read-service";
import { prisma } from "@/lib/db/prisma";
import type { CampusData } from "./campus";
import { readDocumentText, soleDocument } from "./document-source";
import { searchActivities } from "./event-search";
import { readPosters } from "./posters";
import { relatedItems } from "./reviewed-search";
import { readBriefs } from "./timeline";

export const campusData: CampusData = {
  posters: readPosters,
  briefs: (ids) => readBriefs(prisma, ids),
  related: (query) => relatedItems(prisma, query),
  async article(id, signal) {
    const row = await getPublicPublicationById(id);
    if (!row) return null;
    const r = row.revision;
    const file = signal && soleDocument(r);
    let document: Awaited<ReturnType<typeof readDocumentText>>;
    if (signal && file) {
      try {
        document = await readDocumentText(file, signal);
      } catch (error) {
        if (
          !(error instanceof Error) ||
          error.message !== "document conversion"
        )
          throw error;
        // The PDF bytes were verified before conversion failed. Treat it as
        // a scanned document and let any registered page images supply the
        // evidence instead of turning a converter outage into an agent 500.
        document = { documentId: file.sha256, scanned: true };
      }
    }
    return {
      title: r.title,
      publicationType: row.publicationType,
      imageIds: r.images.map((i) => i.id),
      body: file
        ? ""
        : r.bodyText?.trim() ||
          r.bodyMarkdown?.replace(/!\[[^\]]*\]\([^)]*\)/g, "").trim() ||
          "",
      ...document,
      publishedAt: r.publishedAt,
      revisionId: r.id,
    };
  },
  async news(query) {
    const rows = await searchPublicationHeadlines(query, 7, {
      includeSummary: true,
    });
    return rows.map(({ id, title, publicationType, publishedAt, summary }) => ({
      id,
      title,
      publicationType,
      publishedAt,
      summary: summary ?? undefined,
    }));
  },
  activities: (args) => searchActivities(prisma, args),
};
