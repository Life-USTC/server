import { periodText } from "@/features/agent/lib/timeline";
import { readBriefs } from "@/features/agent/server/timeline";
import { sectionSummary } from "@/features/catalog/lib/catalog-list-display";
import { CATALOG_SEARCH_MIN_LENGTH } from "@/features/catalog/lib/catalog-list-query";
import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import {
  publicationDetailHref,
  publicationListHref,
} from "@/features/publications/lib/publication-page-navigation";
import { publicationQuery } from "@/features/publications/lib/publication-query";
import { searchPublicationHeadlines } from "@/features/publications/server/publication-public-read-service";
import { catalogQuestionText } from "@/features/search/lib/public-search";
import {
  searchCoursesForGlobal,
  searchSectionsForGlobal,
  searchTeachersForGlobal,
} from "@/features/search/server/global-search-catalog-queries";
import {
  searchActivityDirectory,
  searchRooms,
  searchYoungOrganizers,
} from "@/features/search/server/global-search-directories";
import { searchLinksForGlobal } from "@/features/search/server/global-search-link-queries";
import type {
  GlobalSearchResponse,
  GlobalSearchResultGroup,
  GlobalSearchResultGroupType,
  GlobalSearchResultItem,
} from "@/features/search/server/global-search-types";
import { GLOBAL_SEARCH_GROUP_ORDER } from "@/features/search/server/global-search-types";
import { sectionDetailHomeworkPath } from "@/features/section-detail/lib/section-detail-tab";
import { todoDetailHref } from "@/features/workspace/lib/workspace-nav";
import type { AppLocale } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";
import { prisma, withUserDbContext } from "@/lib/db/prisma";
import { logAppEvent } from "@/lib/log/app-logger";
import type { PublicRuntimeCacheAnalyticsNamespace } from "@/lib/metrics/analytics-engine";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";
import { ilike } from "@/lib/query-filter-helpers";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import {
  formatShanghaiDate,
  formatShanghaiTime,
} from "@/lib/time/shanghai-format";

const DEFAULT_LIMIT = 5;
/** Catalog search is shared across users; a five-minute lifetime bounds every cache layer. */
const SEARCH_CATALOG_CACHE_TTL_MS = 300_000;

function catalogPrimaryName(item: {
  nameCn?: string | null;
  namePrimary?: string | null;
}) {
  return item.namePrimary ?? item.nameCn ?? "";
}

function toCourseItem(course: {
  code: string;
  jwId: number;
  nameCn: string | null;
  namePrimary: string | null;
}): GlobalSearchResultItem {
  return {
    id: `course:${course.jwId}`,
    title: catalogPrimaryName(course),
    description: course.code,
    href: `/catalog/courses/${course.jwId}`,
  };
}

function toSectionItem(
  section: {
    campus: {
      nameCn: string | null;
      namePrimary: string | null;
    } | null;
    code: string;
    course: {
      code: string;
      nameCn: string | null;
      namePrimary: string | null;
    };
    jwId: number;
    semester: { nameCn: string | null } | null;
    teachers: Array<{
      nameCn: string | null;
      namePrimary: string | null;
    }>;
  },
  locale: AppLocale,
  unknownSemester: string,
): GlobalSearchResultItem {
  const semesterName = section.semester?.nameCn
    ? formatSemesterName(locale, section.semester.nameCn)
    : unknownSemester;
  const campusName = section.campus ? catalogPrimaryName(section.campus) : null;
  const description = [semesterName, campusName || null]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
  return {
    id: `section:${section.jwId}`,
    code: section.code,
    title: sectionSummary(section, locale),
    description: description || null,
    href: `/catalog/sections/${section.jwId}`,
  };
}

async function searchCatalogGroups(
  query: string,
  locale: AppLocale,
  limit: number,
): Promise<GlobalSearchResultGroup[]> {
  const messages = getMessages(locale);
  const [courses, teachers, sections] = await Promise.all([
    searchCoursesForGlobal(query, locale, limit),
    searchTeachersForGlobal(query, locale, limit),
    searchSectionsForGlobal(query, locale, limit),
  ]);

  const groupItems: Partial<
    Record<GlobalSearchResultGroupType, GlobalSearchResultItem[]>
  > = {
    courses: courses.map(toCourseItem),
    teachers: teachers.map((teacher) => ({
      id: `teacher:${teacher.id}`,
      title: catalogPrimaryName(teacher),
      description: teacher.department
        ? catalogPrimaryName(teacher.department) || teacher.code
        : teacher.code,
      href: `/catalog/teachers/${teacher.id}`,
    })),
    sections: sections.map((section) =>
      toSectionItem(section, locale, messages.common.unknown),
    ),
  };

  return GLOBAL_SEARCH_GROUP_ORDER.flatMap((type) => {
    const items = groupItems[type] ?? [];
    return items.length > 0 ? [{ type, items }] : [];
  });
}

/** Read current articles separately from the catalog cache. A withdrawal,
 * corrected revision or new analysis never needs a catalog import. */
async function searchPublicationGroups(
  query: string,
  locale: AppLocale,
  limit: number,
): Promise<GlobalSearchResultGroup[]> {
  const rows = await searchPublicationHeadlines(query, limit);
  if (!rows.length) return [];
  const { publications: copy, campusUpdates: labels } = getMessages(locale);
  const briefs = await readBriefs(
    prisma,
    rows.map((row) => row.id),
  );
  function status(id: string) {
    const items = briefs.get(id)?.items;
    if (!items?.length) return;
    const updated = items.some((item) => item.publicationId !== id);
    if (items.length > 1) return updated ? labels.updated : undefined;
    const [item] = items;
    const state = labels.state[item.state];
    // Keep the link and publication date of the matching article. An old
    // headline must not make the superseded schedule look current.
    if (updated) return [labels.updated, state].join(" · ");
    return [state, periodText(item, labels)].join(" · ");
  }
  const hrefs = {
    news: publicationListHref({ type: "news", query, fold: true }),
    notice: publicationListHref({ type: "notice", query, fold: true }),
  };
  const matchedTypes = new Set(rows.map((row) => row.publicationType));
  const publicationRoutes = (["news", "notice"] as const)
    .filter((type) => matchedTypes.has(type))
    .map((type) => ({ type, href: hrefs[type] }));
  return [
    {
      type: "publications",
      publicationRoutes,
      ...(publicationRoutes.length === 1 && {
        viewAllHref: publicationRoutes[0].href,
      }),
      items: rows.map((row) => ({
        id: `publication:${row.id}`,
        title: row.title,
        description: [
          copy[row.publicationType],
          status(row.id),
          row.publishedAt && formatShanghaiDate(row.publishedAt),
          row.source,
        ]
          .filter(Boolean)
          .join(" · "),
        href: publicationDetailHref(
          row.id,
          hrefs[row.publicationType],
          row.publicationType,
        ),
      })),
    },
  ];
}

function searchLinkGroups(
  query: string,
  locale: AppLocale,
  limit: number,
): GlobalSearchResultGroup[] {
  const items = searchLinksForGlobal(query, locale, limit).map((link) => ({
    id: `link:${link.slug}`,
    title: link.title,
    description: link.description,
    href: link.url,
    external: true,
  }));
  return items.length > 0 ? [{ type: "links", items }] : [];
}

function directoryHref(
  type: GlobalSearchResultGroupType,
  query: string,
  subject: string,
) {
  switch (type) {
    case "sections":
    case "teachers":
    case "courses":
    case "links":
      return `/catalog/${type}?${new URLSearchParams({ search: subject })}`;
    case "rooms":
      return `/campus/map?${new URLSearchParams({ q: query })}`;
    case "youngEvents":
      return `/activities?${new URLSearchParams({ search: query })}`;
    case "youngOrganizers":
      return `/catalog/young-organizers?${new URLSearchParams({ search: query })}`;
    case "publications":
    case "homeworks":
    case "todos":
      return undefined;
  }
}

function orderSearchGroups(
  groups: GlobalSearchResultGroup[],
  query: string,
  subject: string,
  publicationsFirst: boolean,
): GlobalSearchResultGroup[] {
  const groupsByType = new Map(groups.map((group) => [group.type, group]));

  const order = publicationsFirst
    ? [
        "publications" as const,
        ...GLOBAL_SEARCH_GROUP_ORDER.filter((type) => type !== "publications"),
      ]
    : GLOBAL_SEARCH_GROUP_ORDER;
  return order.flatMap((type) => {
    const group = groupsByType.get(type);
    if (!group?.items.length) return [];
    const viewAllHref =
      group.viewAllHref ?? directoryHref(type, query, subject);
    return [{ ...group, ...(viewAllHref && { viewAllHref }) }];
  });
}

function catalogSearchCacheKey(query: string, limit: number) {
  return `${limit}:${query}`;
}

async function searchCachedCatalogGroups(input: {
  limit: number;
  locale: AppLocale;
  origin: string;
  query: string;
}): Promise<GlobalSearchResultGroup[]> {
  const namespace: PublicRuntimeCacheAnalyticsNamespace = `search:catalog:v6:${input.locale}`;
  return cachedCatalogRuntimeData(
    namespace,
    catalogSearchCacheKey(input.query, input.limit),
    input.origin,
    () => searchCatalogGroups(input.query, input.locale, input.limit),
    { cacheInKv: true, ttlMs: SEARCH_CATALOG_CACHE_TTL_MS },
  );
}

function workspaceCourseName(
  course: { nameCn: string | null; nameEn: string | null },
  locale: AppLocale,
) {
  if (locale === "en-us") {
    return course.nameEn ?? course.nameCn ?? "";
  }
  return course.nameCn ?? course.nameEn ?? "";
}

async function searchWorkspaceGroups(
  query: string,
  userId: string,
  locale: AppLocale,
  limit: number,
): Promise<GlobalSearchResultGroup[]> {
  return withUserDbContext(userId, async (tx) => {
    const homeworks = await runCloudflareTraceSpan(
      "search.workspace.homeworks",
      { "search.scope": "workspace" },
      () =>
        tx.homework.findMany({
          where: {
            deletedAt: null,
            title: ilike(query),
            section: {
              sectionSubscriptions: { some: { userId } },
            },
          },
          select: {
            id: true,
            title: true,
            section: {
              select: {
                jwId: true,
                course: {
                  select: {
                    nameCn: true,
                    nameEn: true,
                  },
                },
              },
            },
          },
          orderBy: [{ submissionDueAt: "asc" }, { createdAt: "desc" }],
          take: limit,
        }),
    );
    const todos = await runCloudflareTraceSpan(
      "search.workspace.todos",
      { "search.scope": "workspace" },
      () =>
        tx.todo.findMany({
          where: {
            userId,
            OR: [{ title: ilike(query) }, { content: ilike(query) }],
          },
          select: {
            id: true,
            title: true,
            dueAt: true,
            completed: true,
            priority: true,
          },
          orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
          take: limit,
        }),
    );

    const groups: GlobalSearchResultGroup[] = [];
    if (homeworks.length > 0) {
      groups.push({
        type: "homeworks",
        items: homeworks.map((homework) => ({
          id: `homework:${homework.id}`,
          title: homework.title,
          description: homework.section
            ? workspaceCourseName(homework.section.course, locale)
            : null,
          href: homework.section?.jwId
            ? sectionDetailHomeworkPath(homework.section.jwId, {
                homeworkId: homework.id,
              })
            : "/workspace/homeworks",
        })),
      });
    }
    if (todos.length > 0) {
      const labels = getMessages(locale).todos;
      groups.push({
        type: "todos",
        items: todos.map((todo) => ({
          id: `todo:${todo.id}`,
          title: todo.title,
          description: [
            todo.completed && labels.filterCompleted,
            todo.dueAt &&
              `${formatShanghaiDate(todo.dueAt)} ${formatShanghaiTime(todo.dueAt)}`,
            labels.priority[todo.priority],
          ]
            .filter(Boolean)
            .join(" · "),
          href: todoDetailHref(todo.id),
        })),
      });
    }
    return groups;
  });
}

export async function searchGlobally(input: {
  limit?: number;
  locale: AppLocale;
  origin: string;
  query: string;
  userId?: string | null;
}): Promise<GlobalSearchResponse> {
  const query = input.query.trim();
  const limit = input.limit ?? DEFAULT_LIMIT;
  const userId = input.userId;
  if (query.length < CATALOG_SEARCH_MIN_LENGTH) {
    return { query, groups: [] };
  }

  const subject = catalogQuestionText(query);
  const catalogGroupsPromise = runCloudflareTraceSpan(
    "search.catalog",
    { "search.scope": "catalog" },
    () =>
      searchCachedCatalogGroups({
        limit,
        locale: input.locale,
        origin: input.origin,
        query: subject,
      }),
  );
  const workspaceGroupsPromise = userId
    ? runCloudflareTraceSpan(
        "search.workspace",
        { "search.scope": "workspace" },
        () => searchWorkspaceGroups(query, userId, input.locale, limit),
      ).catch((error): GlobalSearchResultGroup[] => {
        // Workspace results are optional; catalog results still stand on their own.
        logAppEvent(
          "warn",
          "Global search workspace query failed",
          { source: "global-search" },
          error,
        );
        return [];
      })
    : Promise.resolve([]);
  const [
    catalogGroups,
    workspaceGroups,
    events,
    organizers,
    rooms,
    publicationGroups,
  ] = await Promise.all([
    catalogGroupsPromise,
    workspaceGroupsPromise,
    runCloudflareTraceSpan(
      "search.activities",
      { "search.scope": "activities" },
      () => searchActivityDirectory(query, input.locale, limit),
    ),
    runCloudflareTraceSpan(
      "search.young-organizers",
      { "search.scope": "young-organizers" },
      () => searchYoungOrganizers(query, input.locale, limit),
    ),
    runCloudflareTraceSpan("search.rooms", { "search.scope": "rooms" }, () =>
      searchRooms(query, input.locale, limit),
    ),
    runCloudflareTraceSpan(
      "search.publications",
      { "search.scope": "publications" },
      () => searchPublicationGroups(query, input.locale, limit),
    ),
  ]);
  const linkGroups = searchLinkGroups(subject, input.locale, limit);
  const parsed = publicationQuery(query);

  return {
    query,
    groups: orderSearchGroups(
      [
        ...catalogGroups,
        events,
        organizers,
        rooms,
        ...linkGroups,
        ...publicationGroups,
        ...workspaceGroups,
      ],
      query,
      subject,
      Boolean(parsed?.topics.length || parsed?.type),
    ),
  };
}
