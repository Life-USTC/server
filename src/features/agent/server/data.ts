import {
  getPublicPublicationById,
  listPublications,
} from "@/features/publications/server/publication-public-read-service";
import {
  listYoungCalendarEvents,
  listYoungEvents,
} from "@/features/young/server/young-event-service";
import { prisma } from "@/lib/db/prisma";
import type { CampusData } from "./campus";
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
    const page = await listPublications({
      filters: { query, fold: true },
      pagination: { page: 1, pageSize: 6 },
    });
    return page.data.map(({ id, revision: r }) => ({
      id,
      title: r.title,
      publishedAt: r.publishedAt,
      summary: r.summary?.slice(0, 230),
    }));
  },
  async events({ date, time, keyword }) {
    const rows = date
      ? (
          await listYoungCalendarEvents({
            dateFrom: date,
            dateTo: date,
            timeBasis: "activity",
            search: keyword,
          })
        ).data
          .filter((e) => e.startAt?.startsWith(date))
          .sort(
            (a, b) =>
              Number(b.startAt?.slice(11, 16) === time) -
              Number(a.startAt?.slice(11, 16) === time),
          )
      : (await listYoungEvents({ search: keyword, page: 1, pageSize: 6 })).data;
    return rows
      .slice(0, 6)
      .map(({ youngId, name, startAt, endAt, location, applyEndAt }) => ({
        youngId,
        name,
        startAt,
        endAt,
        location,
        applyEndAt,
      }));
  },
};
