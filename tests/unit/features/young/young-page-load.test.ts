import { beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => ({
  listYoungEvents: vi.fn(),
  listYoungCalendarEvents: vi.fn(),
  listYoungEventCategories: vi.fn(),
  listYoungWebOrganizers: vi.fn(),
  getYoungOrganizer: vi.fn(),
  getYoungEvent: vi.fn(),
  getYoungSourceFreshness: vi.fn(),
}));
const options = vi.hoisted(() => vi.fn());
vi.mock("@/features/young/server/young-event-service", () => service);
vi.mock("@/features/young/server/young-organizer-service", () => ({
  listYoungOrganizerOptions: options,
  listYoungWebOrganizers: service.listYoungWebOrganizers,
}));

import {
  loadYoungCalendarPage,
  loadYoungEventDetailPage,
  loadYoungEventsPage,
  loadYoungOrganizerDetailPage,
  loadYoungOrganizersPage,
} from "@/features/young/server/young-page-load";

const source = { status: "unknown", lastSyncedAt: null };
const page = (
  data: unknown[] = [],
  total = data.length,
  number = 1,
  size = 100,
) => ({
  data,
  pagination: {
    page: number,
    pageSize: size,
    total,
    totalPages: Math.max(1, Math.ceil(total / size)),
  },
  source,
  unknownDateCount: 7,
});
const event = (url: string) => ({
  locals: { locale: "en-us" as const },
  url: new URL(url, "https://example.test"),
  request: new Request(new URL(url, "https://example.test")),
});
beforeEach(() => {
  vi.resetAllMocks();
  service.listYoungEvents.mockResolvedValue(page());
  service.listYoungCalendarEvents.mockResolvedValue({
    data: [],
    source,
    unknownDateCount: 7,
  });
  service.listYoungEventCategories.mockResolvedValue(["Workshop"]);
  service.getYoungSourceFreshness.mockResolvedValue(source);
  service.listYoungWebOrganizers.mockResolvedValue(page());
  service.getYoungOrganizer.mockResolvedValue(null);
  service.getYoungEvent.mockResolvedValue(null);
  options.mockResolvedValue([{ id: "club", name: "Club" }]);
});
describe("public Young page loaders", () => {
  it("keeps list filters and page in the query while loading organizer identities only", async () => {
    const result = await loadYoungEventsPage(
      event(
        "/catalog/young-events?page=2&dateUnknown=true&timeBasis=registration&active=false&organizerId=club&search=run&category=sport",
      ),
    );
    expect(service.listYoungEvents).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 2,
        dateUnknown: true,
        timeBasis: "registration",
        active: false,
        organizerId: "club",
        search: "run",
        category: "sport",
        tableStatusLabels: {
          statusOpen: "Current signup list",
          statusClosed: "Historical activity list",
        },
      }),
      "window",
    );
    expect(result.organizers).toEqual([{ id: "club", name: "Club" }]);
    expect(service.listYoungWebOrganizers).not.toHaveBeenCalled();
  });
  it("does not read organizer options for the default event list", async () => {
    options.mockRejectedValue(new Error("organizer options unavailable"));
    const result = await loadYoungEventsPage(event("/catalog/young-events"));
    expect(result.organizers).toEqual([]);
    expect(options).not.toHaveBeenCalled();
  });
  it("keeps only the selected organizer labels for a filtered event list", async () => {
    options.mockResolvedValue([
      { id: "club", name: "Club" },
      { id: "school:42", name: "School" },
      { id: "other", name: "Other" },
    ]);
    const result = await loadYoungEventsPage(
      event(
        "/catalog/young-events?organizerId=club&organizerId=%20school%3A42",
      ),
    );
    expect(result.organizers).toEqual([
      { id: "club", name: "Club" },
      { id: "school:42", name: "School" },
    ]);
  });
  it("passes Chinese membership fallback labels without changing upstream status filters", async () => {
    await loadYoungEventsPage({
      ...event("/catalog/young-events?status=审核中"),
      locals: { locale: "zh-cn" },
    });
    expect(service.listYoungEvents).toHaveBeenCalledWith(
      expect.objectContaining({
        tableFilters: { status: "审核中" },
        tableStatusLabels: {
          statusOpen: "当前报名列表",
          statusClosed: "历史活动列表",
        },
      }),
      "window",
    );
  });
  it("loads the complete calendar range and retains unknown-date counts separately", async () => {
    const events = Array.from({ length: 201 }, (_, index) => ({
      youngId: String(index),
    }));
    service.listYoungCalendarEvents.mockResolvedValue({
      data: events,
      source,
      unknownDateCount: 7,
    });
    const result = await loadYoungCalendarPage(
      event(
        "/catalog/young-events/calendar?view=week&date=2035-09-15&timeBasis=registration&organizerId=club&search=reading&module=智&activityLevel=校级",
      ),
    );
    expect(result.data).toEqual(events);
    expect(result.range).toEqual({ start: "2035-09-09", end: "2035-09-15" });
    expect(result.unknownDateCount).toBe(7);
    expect(service.listYoungCalendarEvents).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        dateFrom: "2035-09-09",
        dateTo: "2035-09-15",
        timeBasis: "registration",
        organizerId: "club",
        search: "reading",
        module: "智",
        activityLevel: "校级",
      }),
    );
    expect(service.listYoungEvents).not.toHaveBeenCalled();
  });
  it("rejects a failed range read rather than displaying an incomplete calendar", async () => {
    service.listYoungCalendarEvents.mockRejectedValue(
      new Error("database unavailable"),
    );
    await expect(
      loadYoungCalendarPage(
        event("/catalog/young-events/calendar?view=day&date=2035-09-15"),
      ),
    ).rejects.toThrow("database unavailable");
  });
  it("renders a filtered calendar independently of unused filter-option reads", async () => {
    service.listYoungEventCategories.mockRejectedValue(
      new Error("category options unavailable"),
    );
    options.mockRejectedValue(new Error("organizer options unavailable"));

    const result = await loadYoungCalendarPage(
      event(
        "/catalog/young-events/calendar?view=day&date=2035-09-15&organizerId=club&category=sport",
      ),
    );

    expect(result.filters).toMatchObject({
      organizerId: "club",
      category: "sport",
    });
    expect(result.data).toEqual([]);
    expect(result.source).toEqual(source);
    expect(result).not.toHaveProperty("categories");
    expect(result).not.toHaveProperty("organizers");
    expect(service.listYoungEventCategories).not.toHaveBeenCalled();
    expect(options).not.toHaveBeenCalled();
  });
  it("defaults invalid view and date values to a usable month", async () => {
    const result = await loadYoungCalendarPage(
      event(
        "/catalog/young-events/calendar?view=no&date=invalid&active=true&timeBasis=no",
      ),
    );
    expect(result.view).toBe("month");
    expect(result.filters).toMatchObject({
      active: true,
      timeBasis: "activity",
    });
    expect(result.anchorDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it("paginates organizer search and activity histories", async () => {
    await loadYoungOrganizersPage(
      event("/catalog/young-events/organizers?search=Club&page=3"),
    );
    expect(service.listYoungWebOrganizers).toHaveBeenCalledWith(
      expect.objectContaining({ search: "Club", page: 3, activeFirst: true }),
    );
    await loadYoungOrganizerDetailPage({
      ...event(
        "/catalog/young-events/organizers/club?page=4&organizerId=other&location=hall",
      ),
      organizerId: "club",
    });
    expect(service.getYoungOrganizer).toHaveBeenCalledWith("club");
    expect(service.listYoungEvents).toHaveBeenCalledWith(
      expect.objectContaining({
        organizerId: "club",
        page: 4,
        tableFilters: { location: "hall", organizerId: "club" },
      }),
      "window",
    );
  });
  it("never embeds private comment state in public detail SSR", async () => {
    service.getYoungEvent.mockResolvedValue({
      youngId: "42",
    });
    const result = await loadYoungEventDetailPage({
      ...event("/catalog/young-events/42"),
      youngId: "42",
    });
    expect(service.getYoungEvent).toHaveBeenCalledWith("42", "web");
    expect(result.event).toEqual({ youngId: "42" });
    expect(Object.keys(result.copy).sort()).toEqual([
      "comments",
      "youngEvents",
    ]);
    expect(result.commentsData).toBeNull();
    expect(result.source).toEqual(source);
  });
});
