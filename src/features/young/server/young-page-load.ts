import { error } from "@sveltejs/kit";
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
  listYoungCalendarEvents,
  listYoungEventCategories,
  listYoungEvents,
  type YoungEventTimeBasis,
} from "@/features/young/server/young-event-service";
import {
  optionalValue,
  parsePositivePage,
  toLoadData,
} from "@/lib/load-data-utils";
import {
  getWorkspacePageCopy,
  getYoungCalendarPageCopy,
} from "@/lib/shell/page-copy";
import type { AppPageLoadEvent } from "@/lib/shell/page-load-types";
import {
  listYoungOrganizerOptions,
  listYoungWebOrganizers,
} from "./young-organizer-service";
import { parseYoungTableFilters } from "./young-table-filter-schema";

function tableFiltersFromUrl(url: URL, kind: "events" | "organizers") {
  try {
    return parseYoungTableFilters(url.searchParams, kind);
  } catch {
    error(400, "Invalid table filters");
  }
}

export type YoungEventsPageFilters = {
  dateUnknown?: boolean;
  timeBasis?: YoungEventTimeBasis;
  active?: boolean;
  category?: string;
  module?: string;
  activityLevel?: string;
  search?: string;
  organizerId?: string;
};

export type YoungCalendarPageFilters = {
  search?: string;
  module?: string;
  activityLevel?: string;
  active?: boolean;
  category?: string;
  organizerId?: string;
  timeBasis: YoungEventTimeBasis;
};

function parseActiveParam(value: string | null): boolean | undefined {
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
}

export async function loadYoungEventsPage({ locals, url }: AppPageLoadEvent) {
  const tableFilters = tableFiltersFromUrl(url, "events");
  const copy = getWorkspacePageCopy(locals.locale);
  const filters: YoungEventsPageFilters = {
    dateUnknown: parseActiveParam(url.searchParams.get("dateUnknown")),
    timeBasis: parseTimeBasis(url.searchParams.get("timeBasis")),
    active: parseActiveParam(url.searchParams.get("active")),
    category: optionalValue(url.searchParams.get("category")),
    module: optionalValue(url.searchParams.get("module")),
    activityLevel: optionalValue(url.searchParams.get("activityLevel")),
    search: optionalValue(url.searchParams.get("search")),
    organizerId: optionalValue(url.searchParams.get("organizerId")),
  };
  const page = parsePositivePage(url.searchParams.get("page"));

  const [result, categories, organizers] = await Promise.all([
    listYoungEvents(
      {
        tableFilters,
        tableStatusLabels: {
          statusOpen: copy.youngEvents.statusActive,
          statusClosed: copy.youngEvents.statusEnded,
        },
        active: filters.active,
        category: filters.category,
        module: filters.module,
        activityLevel: filters.activityLevel,
        search: filters.search,
        dateUnknown: filters.dateUnknown,
        timeBasis: filters.timeBasis,
        organizerId: filters.organizerId,
        page,
        pageSize: CATALOG_PAGE_SIZE,
      },
      "window",
    ),
    listYoungEventCategories(),
    listYoungOrganizerOptions(),
  ]);

  return {
    copy,
    ...toLoadData({
      locale: locals.locale,
      data: result.data,
      pagination: result.pagination,
      filters,
      tableFilters,
      categories,
      organizers,
      source: result.source,
    }),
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
  const anchorDate = normalizeYoungCalendarDate(url.searchParams.get("date"));
  const range = youngCalendarRange(view, anchorDate);
  const filters: YoungCalendarPageFilters = {
    search: optionalValue(url.searchParams.get("search")),
    module: optionalValue(url.searchParams.get("module")),
    activityLevel: optionalValue(url.searchParams.get("activityLevel")),
    active: parseActiveParam(url.searchParams.get("active")),
    category: optionalValue(url.searchParams.get("category")),
    organizerId: optionalValue(url.searchParams.get("organizerId")),
    timeBasis: parseTimeBasis(url.searchParams.get("timeBasis")),
  };
  const result = await listYoungCalendarEvents({
    search: filters.search,
    module: filters.module,
    activityLevel: filters.activityLevel,
    active: filters.active,
    category: filters.category,
    organizerId: filters.organizerId,
    dateFrom: range.start,
    dateTo: range.end,
    timeBasis: filters.timeBasis,
  });

  return {
    copy: getYoungCalendarPageCopy(locals.locale),
    ...toLoadData({
      locale: locals.locale,
      view,
      anchorDate,
      range,
      filters,
      data: result.data,
      unknownDateCount: result.unknownDateCount,
      source: result.source,
    }),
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
    copy: getWorkspacePageCopy(locals.locale),
    ...toLoadData({
      locale: locals.locale,
      data: result.data,
      pagination: result.pagination,
      search,
      tableFilters,
      source,
    }),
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
  const copy = getWorkspacePageCopy(locals.locale);
  const organizerResult = getYoungOrganizer(organizerId);
  const sourceId = youngOrganizationSourceId(organizerId);
  // Only a canonical school ID already matches the scope returned by lookup.
  const organizerScope =
    sourceId && youngOrganizationFilter(sourceId) === organizerId
      ? Promise.resolve(organizerId)
      : organizerResult.then((organizer) => organizer?.id ?? organizerId);
  const [organizer, categories, events] = await Promise.all([
    organizerResult,
    listYoungEventCategories(),
    organizerScope.then((scope) =>
      listYoungEvents(
        {
          organizerId: scope,
          tableFilters: { ...tableFilters, organizerId: scope },
          dateUnknown: parseActiveParam(
            scopedUrl.searchParams.get("dateUnknown"),
          ),
          timeBasis: parseTimeBasis(scopedUrl.searchParams.get("timeBasis")),
          tableStatusLabels: {
            statusOpen: copy.youngEvents.statusActive,
            statusClosed: copy.youngEvents.statusEnded,
          },
          page: parsePositivePage(url.searchParams.get("page")),
          pageSize: CATALOG_PAGE_SIZE,
        },
        "window",
      ),
    ),
  ]);
  return {
    copy,
    ...toLoadData({
      locale: locals.locale,
      organizer,
      events,
      categories,
      tableFilters,
      source: events.source,
    }),
  };
}

export async function loadYoungEventDetailPage({
  locals,
  youngId,
}: AppPageLoadEvent & { youngId: string }) {
  const [event, source] = await Promise.all([
    getYoungEvent(youngId, "web"),
    getYoungSourceFreshness(),
  ]);

  const { comments, youngEvents } = getWorkspacePageCopy(locals.locale);
  return toLoadData({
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
    commentsData: null,
    source,
  });
}
