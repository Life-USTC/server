import { getCachedSitemap } from "@/features/catalog/server/sitemap-cache";
import { capPublicCatalogCacheHeaders } from "@/lib/cache/public-data-freshness";
import { prisma } from "@/lib/db/prisma";
import { createCrawlerDiscoveryResponse } from "@/lib/seo/crawler-discovery-response";
import { getCanonicalOrigin } from "@/lib/site-url";
import type { RequestHandler } from "./$types";

const STATIC_ROUTES = [
  "/",
  "/catalog/courses",
  "/catalog/sections",
  "/catalog/teachers",
  "/catalog/bus",
  "/catalog/links",
  "/campus/map",
  "/catalog/weather",
  "/activities",
  "/activities/calendar",
  "/news",
  "/notices",
  "/api/docs/tag/catalog-section",
  "/usage/mobile",
  "/usage/bot",
  "/usage/mcp",
  "/usage/cli",
  "/privacy",
  "/terms",
];

async function getEntityUrls(origin: string) {
  const [courses, sections, teachers, youngEvents] = await Promise.all([
    prisma.course.findMany({
      orderBy: { jwId: "asc" },
      select: { jwId: true },
    }),
    prisma.section.findMany({
      where: { retiredAt: null },
      orderBy: { jwId: "asc" },
      select: { jwId: true },
    }),
    prisma.teacher.findMany({ orderBy: { id: "asc" }, select: { id: true } }),
    // Only signup-open events are worth indexing; ended events churn quickly.
    prisma.youngEvent.findMany({
      where: { isActive: true },
      orderBy: { youngId: "asc" },
      select: { youngId: true },
    }),
  ]);

  const courseUrls = courses.map(
    ({ jwId }) => `${origin}/catalog/courses/${jwId}`,
  );
  const sectionUrls = sections.map(
    ({ jwId }) => `${origin}/catalog/sections/${jwId}`,
  );
  const teacherUrls = teachers.map(
    ({ id }) => `${origin}/catalog/teachers/${id}`,
  );
  const youngEventUrls = youngEvents.map(
    ({ youngId }) => `${origin}/activities/${youngId}`,
  );

  return [...courseUrls, ...sectionUrls, ...teacherUrls, ...youngEventUrls];
}

async function loadSitemapUrls() {
  const origin = getCanonicalOrigin();
  const entityUrls = await getEntityUrls(origin);
  return [...STATIC_ROUTES.map((route) => `${origin}${route}`), ...entityUrls];
}

export const GET: RequestHandler = async ({ request, url }) => {
  const part = url.searchParams.get("part");
  if (part !== null && !/^[1-9]\d*$/.test(part)) {
    return new Response(null, { status: 404 });
  }
  const documents = await getCachedSitemap(loadSitemapUrls);
  const sitemap = documents[part === null ? 0 : Number(part)];
  if (!sitemap) return new Response(null, { status: 404 });

  const response = await createCrawlerDiscoveryResponse({
    body: sitemap.body,
    contentType: "application/xml; charset=utf-8",
    etag: sitemap.etag,
    request,
  });
  capPublicCatalogCacheHeaders(response.headers);
  return response;
};
