import {
  getPublicPublicationById,
  searchPublicationHeadlines,
} from "@/features/publications/server/publication-public-read-service";
import { prisma } from "@/lib/db/prisma";
import type { CampusData } from "./campus";
import { searchEvents } from "./event-search";
import { readPosters } from "./posters";
import { relatedItems } from "./reviewed-search";
import { readBriefs } from "./timeline";

export const campusData: CampusData = {
  posters: readPosters,
  briefs: (ids) => readBriefs(prisma, ids),
  related: (query) => relatedItems(prisma, query),
  async article(id) {
    const row = await getPublicPublicationById(id);
    if (!row) return null;
    const r = row.revision;
    return {
      title: r.title,
      imageIds: r.images.map((i) => i.id),
      body:
        r.bodyText?.trim() ||
        r.bodyMarkdown?.replace(/!\[[^\]]*\]\([^)]*\)/g, "").trim() ||
        "",
      publishedAt: r.publishedAt,
      revisionId: r.id,
    };
  },
  async news(query) {
    const rows = await searchPublicationHeadlines(query, 7, {
      includeSummary: true,
    });
    return rows.map(({ id, title, publishedAt, summary }) => ({
      id,
      title,
      publishedAt,
      summary: summary ?? undefined,
    }));
  },
  events: (args) => searchEvents(prisma, args),
};
