import { error } from "@sveltejs/kit";
import {
  activitySourceFilter,
  listActivityCalendar,
  listActivityDirectory,
} from "@/features/activities/server/directory";
import { eventPublications } from "@/features/agent/server/items";
import { CATALOG_PAGE_SIZE } from "@/features/catalog/server/catalog-page-constants";
import {
  normalizeYoungCalendarDate,
  type YoungCalendarView,
  youngCalendarRange,
} from "@/features/young/lib/young-calendar";
import {
  youngOrganizationFilter,
  youngOrganizationSourceId,
} from "@/features/young/lib/young-organization-filter";
import {
  getYoungEvent,
  getYoungOrganizer,
  getYoungSourceFreshness,
  listYoungEventCategories,
  listYoungEvents,
  type YoungEventTimeBasis,
} from "@/features/young/server/young-event-service";
import { getMessages } from "@/i18n/messages.server";
import { recordPublicDataDeadline } from "@/lib/cache/public-data-freshness";
import { prisma } from "@/lib/db/prisma";
import { optionalValue, parsePositivePage } from "@/lib/load-data-utils";
import {
  getYoungCalendarPageCopy,
  getYoungListPageCopy,
} from "@/lib/shell/page-copy";
import type { AppPageLoadEvent } from "@/lib/shell/page-load-types";
import { tableFilterValues } from "@/lib/table-filters";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import {
  matchesYoungEventsView,
  type YoungEventsView,
} from "../lib/young-event-view";
import { organizerProfile } from "./organizer-profile";
import {
  listYoungOrganizerOptions,
  listYoungWebOrganizers,
} from "./young-organizer-service";
import {
  parseYoungTableFilters,
  youngOrganizerChoices,
} from "./young-table-filter-schema";

function tableFiltersFromUrl(url: URL, kind: "events" | "organizers") {
  try {
    return parseYoungTableFilters(url.searchParams, kind);
  } catch {
    error(400, "Invalid table filters");
  }
}

export type YoungCalendarPageFilters = ReturnType<typeof eventPageFilters>;

function eventPageFilters(params: URLSearchParams) {
  const organizerId = optionalValue(params.getAll("organizerId").join(","));
  if (organizerId && !youngOrganizerChoices.safeParse(organizerId).success) {
    error(400, "Invalid organizer selection");
  }
  const sourceId = optionalValue(params.get("organizationId"));
  if (sourceId && sourceId.length > 100) error(400, "Invalid organization ID");

  return {
    timeBasis: parseTimeBasis(params.get("timeBasis")),
    active: parseActiveParam(params.get("active")),
    category: optionalValue(params.get("category")),
    module: optionalValue(params.get("module")),
    activityLevel: optionalValue(params.get("activityLevel")),
    search: optionalValue(params.get("search")),
    // Show a single school filter in the existing organizer control.
    organizerId:
      organizerId ?? (sourceId ? youngOrganizationFilter(sourceId) : undefined),
    organizationId: organizerId ? sourceId : undefined,
    dateFrom: undefined as Date | string | undefined,
    dateTo: undefined as Date | string | undefined,
  };
}

function parseActiveParam(value: string | null): boolean | undefined {
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
}

export async function loadYoungEventsPage({
  locals,
  url,
  view,
}: AppPageLoadEvent & { view?: YoungEventsView }) {
  const tableFilters = tableFiltersFromUrl(url, "events");
  const copy = getYoungListPageCopy(locals.locale);
  const filters = {
    ...eventPageFilters(url.searchParams),
    dateUnknown: parseActiveParam(url.searchParams.get("dateUnknown")),
  };
  if (view) {
    const category = view === "series" ? "系列项目" : "单次项目";
    filters.category = filters.category ?? category;
    if (filters.active === undefined)
      filters.dateFrom = filters.dateFrom ?? new Date();
    tableFilters.category ??= encodeURIComponent(category);
    if (filters.active === undefined)
      tableFilters.startAt ??= formatShanghaiDate(new Date());
  }
  tableFilters.startAtOp = "gte";
  if (filters.organizerId) tableFilters.organizerId = filters.organizerId;
  const page = parsePositivePage(url.searchParams.get("page"));
  const activitySource = activitySourceFilter(url.searchParams.get("source"));
  if (activitySource !== "all") tableFilters.source = activitySource;

  const [result, categories, organizers] = await Promise.all([
    listActivityDirectory(
      {
        tableFilters,
        tableStatusLabels: { locale: locals.locale, copy: copy.youngEvents },
        ...filters,
        page,
        pageSize: CATALOG_PAGE_SIZE,
      },
      activitySource,
    ),
    listYoungEventCategories(),
    listYoungOrganizerOptions(),
  ]);

  return {
    copy,
    locale: locals.locale,
    data: view
      ? result.data.filter((event) => matchesYoungEventsView(event, view))
      : result.data,
    view,
    activitySource,
    pagination: result.pagination,
    filters,
    // A URL with both scopes narrows the result to their intersection.
    tableFilters: filters.organizationId
      ? { ...tableFilters, organizationId: filters.organizationId }
      : tableFilters,
    categories,
    organizers,
    source: result.source,
  };
}

function parseCalendarView(value: string | null): YoungCalendarView {
  return value === "day" || value === "week" || value === "month"
    ? value
    : "month";
}

function parseTimeBasis(value: string | null): YoungEventTimeBasis {
  return value === "registration" ? "registration" : "activity";
}

export async function loadYoungCalendarPage({ locals, url }: AppPageLoadEvent) {
  const view = parseCalendarView(url.searchParams.get("view"));
  const today = formatShanghaiDate(new Date());
  const anchorDate = normalizeYoungCalendarDate(
    url.searchParams.get("date"),
    today,
  );
  const range = youngCalendarRange(view, anchorDate);
  const filters = eventPageFilters(url.searchParams);
  const activitySource = activitySourceFilter(url.searchParams.get("source"));
  const result = await listActivityCalendar(
    {
      ...filters,
      organizerId: tableFilterValues(filters.organizerId),
      dateFrom: range.start,
      dateTo: range.end,
    },
    activitySource,
  );

  return {
    copy: getYoungCalendarPageCopy(locals.locale),
    locale: locals.locale,
    view,
    anchorDate,
    today,
    range,
    activitySource,
    filters,
    data: result.data,
    source: result.source,
  };
}

export async function loadYoungOrganizersPage({
  locals,
  url,
}: AppPageLoadEvent) {
  const page = parsePositivePage(url.searchParams.get("page"));
  const search = optionalValue(url.searchParams.get("search"));
  const tableFilters = tableFiltersFromUrl(url, "organizers");
  const [result, source] = await Promise.all([
    listYoungWebOrganizers({
      activeFirst: true,
      tableFilters,
      search,
      page,
      pageSize: CATALOG_PAGE_SIZE,
    }),
    getYoungSourceFreshness(),
  ]);
  return {
    copy: getYoungListPageCopy(locals.locale),
    locale: locals.locale,
    data: result.data,
    pagination: result.pagination,
    search,
    tableFilters,
    source,
  };
}

export async function loadYoungOrganizerDetailPage({
  locals,
  url,
  organizerId,
}: AppPageLoadEvent & { organizerId: string }) {
  const scopedUrl = new URL(url);
  scopedUrl.searchParams.delete("organizerId");
  const tableFilters = tableFiltersFromUrl(scopedUrl, "events");
  const copy = getYoungListPageCopy(locals.locale);
  const organizerResult = getYoungOrganizer(organizerId);
  const sourceId = youngOrganizationSourceId(organizerId);
  // Only a canonical school ID already matches the scope returned by lookup.
  const organizerScope =
    sourceId && youngOrganizationFilter(sourceId) === organizerId
      ? Promise.resolve(organizerId)
      : organizerResult.then((organizer) => organizer?.id ?? organizerId);
  const [organizer, categories, profile, events] = await Promise.all([
    organizerResult,
    listYoungEventCategories(),
    organizerScope.then(organizerProfile),
    organizerScope.then((scope) =>
      listYoungEvents(
        {
          organizerId: scope,
          tableFilters: { ...tableFilters, organizerId: scope },
          dateUnknown: parseActiveParam(
            scopedUrl.searchParams.get("dateUnknown"),
          ),
          timeBasis: parseTimeBasis(scopedUrl.searchParams.get("timeBasis")),
          tableStatusLabels: { locale: locals.locale, copy: copy.youngEvents },
          page: parsePositivePage(url.searchParams.get("page")),
          pageSize: CATALOG_PAGE_SIZE,
        },
        "window",
      ),
    ),
  ]);
  return {
    copy,
    locale: locals.locale,
    organizer,
    profile,
    publicationTitle: getMessages(locals.locale).publications.title,
    events,
    categories,
    tableFilters,
    source: events.source,
  };
}

export async function loadYoungEventDetailPage({
  locals,
  youngId,
}: AppPageLoadEvent & { youngId: string }) {
  const [event, source, publications] = await Promise.all([
    getYoungEvent(youngId, "web"),
    getYoungSourceFreshness(),
    eventPublications(prisma, youngId),
  ]);
  // Editorial withdrawals are independent of the catalog cache generation.
  if (publications.length) recordPublicDataDeadline(Date.now());

  const { comments, youngEvents } = getMessages(locals.locale);
  return {
    copy: {
      comments: {
        title: comments.title,
        retry: comments.retry,
        loadFailed: comments.loadFailed,
      },
      youngEvents,
    },
    locale: locals.locale,
    event,
    publications,
    source,
  };
}
