import { afterEach, beforeEach, describe, expect, it, test, vi } from "vitest";
import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import { buildYoungEventListQuery } from "@/features/young/server/young-event-query";

const youngDirectoryReadMock = vi.hoisted(() => vi.fn());
const { youngEventMock, youngOrganizerMock, sourceReadMock, calendarReadMock } =
  vi.hoisted(() => ({
    youngEventMock: {
      groupBy: vi.fn(),
      count: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    youngOrganizerMock: {
      count: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    sourceReadMock: vi.fn(),
    calendarReadMock: vi.fn(),
  }));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    youngEvent: youngEventMock,
    youngOrganizer: youngOrganizerMock,
    $queryRaw: youngDirectoryReadMock,
  },
}));

vi.mock("@/features/young/server/young-calendar-query", () => ({
  readYoungSyncedAt: sourceReadMock,
  readYoungCalendarFacts: calendarReadMock,
}));

const revision = vi.hoisted(() => ({ value: "snapshot-1" }));
vi.mock("@/features/catalog/server/catalog-detail-cache-revision", () => ({
  getCatalogDetailCacheRevision: async () => revision.value,
}));
vi.mock("@/lib/site-url", () => ({
  getCanonicalOrigin: () => "https://test.example",
}));

import {
  getYoungEvent,
  getYoungOrganizer,
  getYoungSourceFreshness,
  listYoungCalendarEvents,
  listYoungEventCategories,
  listYoungEvents,
  listYoungOrganizers,
} from "@/features/young/server/young-event-service";
import { listYoungOrganizerOptions } from "@/features/young/server/young-organizer-service";
import { resetPublicRuntimeCacheForTest } from "@/lib/public-runtime-cache";

const RECORD = {
  youngId: "42",
  name: "秋日读书会",
  category: "单次项目",
  department: "校团委",
  organizer: "学生会",
  status: "进行中",
  activityStatusCode: "26",
  signupStatusCode: "26",
  requiresSignup: true,
  location: "东区图书馆",
  imageUrl: null,
  hours: 2.5,
  capacity: 30,
  appliedCount: 12,
  startAt: new Date("2026-09-10T06:00:00.000Z"),
  endAt: null,
  applyStartAt: null,
  applyEndAt: null,
  isActive: true,
  organizerId: "organizer-1",
  sourceMissing: false,
  lastSeenAt: null,
  createdAt: new Date("2026-09-01T00:00:00.000Z"),
  activityLevel: "院级",
  module: "美",
  form: "现场参与",
  grades: "1,2",
  sponsor: "校团委",
  contactName: "张三",
  contactTel: "13800000000",
  duration: 2.5,
  serviceHour: 1.5,
  sumHours: 76,
  sumPersons: 27,
  partakeNum: 30,
  favCount: 4,
  limitNum: 50,
  createdAtUpstream: new Date("2026-08-08T15:53:40.000Z"),
  auditedAt: null,
  updatedAtUpstream: null,
  places: [
    {
      placeInfo: "东区礼堂",
      placeSt: "2026-08-20 14:00:00",
      placeEt: "2026-08-20 16:00:00",
    },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  resetPublicRuntimeCacheForTest();
  revision.value = "snapshot-1";
  youngEventMock.groupBy.mockResolvedValue([]);
  youngDirectoryReadMock.mockResolvedValue([]);
  sourceReadMock.mockResolvedValue(null);
  calendarReadMock.mockResolvedValue({ data: [], unknownDateCount: 0 });
});

afterEach(() => vi.useRealTimers());

describe("young event service", () => {
  it.each([
    {
      name: "known single on-site event",
      fields: {},
      expected: [
        {
          startAt: "2026-09-15T10:00:00+08:00",
          endAt: "2026-09-15T12:00:00+08:00",
        },
      ],
    },
    {
      name: "campaign envelope",
      fields: {
        categoryCode: "1",
        startAt: new Date("2026-09-01T00:00:00+08:00"),
        endAt: new Date("2026-09-30T23:59:00+08:00"),
      },
      expected: [],
    },
    { name: "missing end", fields: { endAt: null }, expected: [] },
    {
      name: "zero-length interval",
      fields: { endAt: new Date("2026-09-15T10:00:00+08:00") },
      expected: [],
    },
    {
      name: "invalid timed slot",
      fields: {
        places: [
          {
            placeInfo: "Lab",
            placeSt: "2026-09-15 11:00:00",
            placeEt: "2026-09-15 10:00:00",
          },
        ],
      },
      expected: [],
    },
    {
      name: "incomplete timed slot",
      fields: {
        places: [
          { placeInfo: "Lab", placeSt: "2026-09-15 11:00:00", placeEt: null },
        ],
      },
      expected: [],
    },
    {
      name: "series slots including overnight",
      fields: {
        categoryCode: "1",
        startAt: new Date("2026-09-14T00:00:00+08:00"),
        endAt: new Date("2026-09-16T00:00:00+08:00"),
        places: [
          {
            placeInfo: "Lab",
            placeSt: "2026-09-14 23:00:00",
            placeEt: "2026-09-15 01:00:00",
          },
          {
            placeInfo: "Lab",
            placeSt: "2026-09-15 13:00:00",
            placeEt: "2026-09-15 14:00:00",
          },
        ],
      },
      expected: [
        {
          startAt: "2026-09-14T23:00:00+08:00",
          endAt: "2026-09-15T01:00:00+08:00",
        },
        {
          startAt: "2026-09-15T13:00:00+08:00",
          endAt: "2026-09-15T14:00:00+08:00",
        },
      ],
    },
  ])(
    "projects canonical conflict intervals for $name",
    async ({ fields, expected }) => {
      youngEventMock.count.mockResolvedValue(1);
      youngEventMock.findMany.mockResolvedValue([
        {
          ...RECORD,
          categoryCode: "0",
          formCode: "0",
          startAt: new Date("2026-09-15T10:00:00+08:00"),
          endAt: new Date("2026-09-15T12:00:00+08:00"),
          places: null,
          ...fields,
        },
      ]);
      expect((await listYoungEvents()).data[0]?.conflictIntervals).toEqual(
        expected,
      );
    },
  );

  it("filters organizer counts before stable page slicing and totals", async () => {
    youngOrganizerMock.findMany.mockResolvedValue([
      { id: "a", name: "A", normalizedName: "a" },
      { id: "b", name: "B", normalizedName: "b" },
      { id: "c", name: "C", normalizedName: "c" },
    ]);
    youngEventMock.groupBy.mockImplementation(async ({ where }) => {
      const predicate = where.AND[1];
      if (predicate.startAt || predicate.endAt) return [];
      return [
        { organizerId: "a", _count: { _all: 1 } },
        { organizerId: "b", _count: { _all: 5 } },
        { organizerId: "c", _count: { _all: 8 } },
      ];
    });
    const result = await listYoungOrganizers({
      activeFirst: true,
      tableFilters: { activeCount: "4", activeCountOp: "gt" },
      page: 2,
      pageSize: 1,
    });
    expect(result.data.map((row) => row.id)).toEqual(["c"]);
    expect(result.pagination).toEqual({
      page: 2,
      pageSize: 1,
      total: 2,
      totalPages: 2,
    });
    expect(youngOrganizerMock.findMany).toHaveBeenCalledWith(
      expect.not.objectContaining({
        skip: expect.anything(),
        take: expect.anything(),
      }),
    );
  });

  it("lists events with filters, ordering, and pagination metadata", async () => {
    youngEventMock.count.mockResolvedValue(21);
    youngEventMock.findMany.mockResolvedValue([RECORD]);

    const result = await listYoungEvents({
      active: true,
      category: "单次项目",
      search: "读书",
      page: 2,
      pageSize: 20,
    });

    expect(youngEventMock.count).toHaveBeenCalledWith({
      where: {
        isActive: true,
        category: "单次项目",
        name: { contains: "读书", mode: "insensitive" },
      },
    });
    expect(youngEventMock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [
          { isActive: "desc" },
          { startAt: { sort: "desc", nulls: "last" } },
          { youngId: "asc" },
        ],
        skip: 20,
        take: 20,
      }),
    );
    expect(result.pagination).toEqual({
      page: 2,
      pageSize: 20,
      total: 21,
      totalPages: 2,
    });
    expect(result.data[0]).toMatchObject({
      youngId: "42",
      name: "秋日读书会",
      isActive: true,
      startAt: "2026-09-10T14:00:00+08:00",
      endAt: null,
    });
  });

  it("returns null detail for unknown youngId", async () => {
    youngEventMock.findUnique.mockResolvedValue(null);
    await expect(getYoungEvent("missing")).resolves.toBeNull();
  });

  it("exposes the distinct activity and signup states", async () => {
    youngEventMock.count.mockResolvedValue(1);
    youngEventMock.findMany.mockResolvedValue([RECORD]);

    const event = (await listYoungEvents({})).data[0];
    expect(event).toMatchObject({
      activityLevel: "院级",
      activityStatusCode: "26",
      signupStatusCode: "26",
      requiresSignup: true,
      module: "美",
      form: "现场参与",
      grades: "1,2",
      sponsor: "校团委",
      contactName: "张三",
      contactTel: "13800000000",
      duration: 2.5,
      serviceHour: 1.5,
      sumHours: 76,
      sumPersons: 27,
      partakeNum: 30,
      favCount: 4,
      limitNum: 50,
      createdAtUpstream: "2026-08-08T23:53:40+08:00",
    });
    expect(event?.places).toEqual([
      {
        placeInfo: "东区礼堂",
        placeSt: "2026-08-20 14:00:00",
        placeEt: "2026-08-20 16:00:00",
      },
    ]);
    expect(event).not.toHaveProperty("registrationStatus");
  });

  it("narrows malformed places payloads to null", async () => {
    youngEventMock.count.mockResolvedValue(1);
    youngEventMock.findMany.mockResolvedValue([
      { ...RECORD, places: ["not-an-object", { placeEt: "only-end" }, 7] },
    ]);

    await expect(
      listYoungEvents({}).then((result) => result.data[0]?.places),
    ).resolves.toBeNull();
  });

  it("filters by module and activity level", async () => {
    youngEventMock.count.mockResolvedValue(0);
    youngEventMock.findMany.mockResolvedValue([]);

    await listYoungEvents({ module: "美", activityLevel: "院级" });

    expect(youngEventMock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ module: "美", activityLevel: "院级" }),
      }),
    );
  });

  it("sanitizes detail rich text and proxies its inline images", async () => {
    youngEventMock.findUnique.mockResolvedValue({
      ...RECORD,
      rawJson: {},
      description:
        '<p onclick="alert(1)">介绍</p><img src="https://young.ustc.edu.cn/login/group1/M00/x.jpg"><script>alert(2)</script>',
      participationNotes: "<p>请提前十分钟到场。</p>",
    });

    const event = await getYoungEvent("42");
    expect(event?.description).toContain(
      'src="/api/catalog/young-events/images/group1/M00/x.jpg"',
    );
    expect(event?.description).not.toContain("onclick");
    expect(event?.description).not.toContain("script");
    expect(event?.participationNotes).toBe("<p>请提前十分钟到场。</p>");
  });

  it("includes rawJson in detail results", async () => {
    youngEventMock.findUnique.mockResolvedValue({
      ...RECORD,
      rawJson: { id: 42, itemName: "秋日读书会" },
    });

    const event = await getYoungEvent("42");
    expect(event?.youngId).toBe("42");
    expect(event?.rawJson).toEqual({ id: 42, itemName: "秋日读书会" });
  });

  it("maps a stored pic path to the local image proxy URL", async () => {
    const withImage = {
      ...RECORD,
      imageUrl: "group1/M00/31/B5/wKgUEWpR3ciAJX_MAABnEoFLBaI860.jpg",
    };
    youngEventMock.findMany.mockResolvedValue([withImage]);
    youngEventMock.count.mockResolvedValue(1);
    youngEventMock.findUnique.mockResolvedValue({ ...withImage, rawJson: {} });

    const listed = await listYoungEvents();
    expect(listed.data[0]?.imageUrl).toBe(
      "/api/catalog/young-events/images/group1/M00/31/B5/wKgUEWpR3ciAJX_MAABnEoFLBaI860.jpg",
    );

    const detail = await getYoungEvent("42");
    expect(detail?.imageUrl).toBe(
      "/api/catalog/young-events/images/group1/M00/31/B5/wKgUEWpR3ciAJX_MAABnEoFLBaI860.jpg",
    );
  });

  it("keeps imageUrl null when the event has no poster", async () => {
    youngEventMock.findMany.mockResolvedValue([RECORD]);
    youngEventMock.count.mockResolvedValue(1);

    const listed = await listYoungEvents();
    expect(listed.data[0]?.imageUrl).toBeNull();
  });

  it("lists distinct non-null categories in order", async () => {
    youngEventMock.findMany.mockResolvedValue([
      { category: "单次项目" },
      { category: "系列项目" },
    ]);

    await expect(listYoungEventCategories()).resolves.toEqual([
      "单次项目",
      "系列项目",
    ]);
    expect(youngEventMock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { category: { not: null } },
        distinct: ["category"],
      }),
    );
  });

  it("uses exclusive interval ends and counts unknown dates without loading them", async () => {
    youngEventMock.count.mockResolvedValueOnce(1).mockResolvedValueOnce(500);
    youngEventMock.findMany.mockResolvedValue([RECORD]);
    const result = await listYoungEvents({
      dateFrom: "2026-09-10",
      dateTo: "2026-09-11",
    });
    expect(youngEventMock.findMany).toHaveBeenCalledTimes(1);
    expect(youngEventMock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            {},
            {
              AND: [
                {
                  startAt: {
                    not: null,
                    lte: new Date("2026-09-11T15:59:59.999Z"),
                  },
                },
                {
                  OR: [
                    { endAt: { gt: new Date("2026-09-09T16:00:00Z") } },
                    { startAt: { gte: new Date("2026-09-09T16:00:00Z") } },
                  ],
                },
              ],
            },
          ],
        },
        take: 20,
      }),
    );
    expect(result.unknownDateCount).toBe(500);
    expect(result.data).toHaveLength(1);
  });

  it("paginates unknown registration dates", async () => {
    youngEventMock.count.mockResolvedValue(500);
    youngEventMock.findMany.mockResolvedValue([]);
    await listYoungEvents({
      dateUnknown: true,
      timeBasis: "registration",
      page: 2,
    });
    expect(youngEventMock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { AND: [{}, { applyStartAt: null }] },
        skip: 20,
        take: 20,
      }),
    );
    await expect(
      listYoungEvents({ dateUnknown: true, dateFrom: "2026-09-10" }),
    ).rejects.toThrow("Unknown-date");
  });

  it("returns organizer counts without loading activity histories", async () => {
    youngOrganizerMock.count.mockResolvedValue(1);
    youngOrganizerMock.findMany.mockResolvedValue([
      { id: "organizer-1", name: "学生会", normalizedName: "学生会" },
    ]);
    youngEventMock.groupBy.mockImplementation(async ({ where }) => {
      const filter = where.AND[1];
      const count = filter.isActive
        ? 10
        : filter.startAt
          ? 20
          : filter.endAt
            ? 2900
            : 3000;
      return [{ organizerId: "organizer-1", _count: { _all: count } }];
    });
    const listed = await listYoungOrganizers({ page: 1, pageSize: 20 });
    expect(listed.data[0]).toEqual({
      id: "organizer-1",
      name: "学生会",
      normalizedName: "学生会",
      totalCount: 3000,
      activeCount: 10,
      upcomingCount: 20,
      historyCount: 2900,
    });
    expect(youngEventMock.findMany).not.toHaveBeenCalled();
    expect(youngEventMock.groupBy).toHaveBeenCalledTimes(4);
  });

  it("orders Web organizers across the active/inactive page boundary without skipping entries", async () => {
    youngOrganizerMock.count.mockResolvedValueOnce(8).mockResolvedValueOnce(3);
    youngOrganizerMock.findMany
      .mockResolvedValueOnce([
        { id: "active-last", name: "Z", normalizedName: "z" },
      ])
      .mockResolvedValueOnce([
        { id: "inactive-first", name: "A", normalizedName: "a" },
      ]);
    const result = await listYoungOrganizers({
      activeFirst: true,
      page: 2,
      pageSize: 2,
      search: "club",
    });
    expect(result.data.map((item) => item.id)).toEqual([
      "active-last",
      "inactive-first",
    ]);
    expect(youngOrganizerMock.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: {
          AND: [
            { name: { contains: "club", mode: "insensitive" } },
            { events: { some: { isActive: true } } },
          ],
        },
        skip: 2,
        take: 1,
      }),
    );
    expect(youngOrganizerMock.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: {
          AND: [
            { name: { contains: "club", mode: "insensitive" } },
            { events: { none: { isActive: true } } },
          ],
        },
        skip: 0,
        take: 1,
      }),
    );
    expect(result.pagination.total).toBe(8);
  });

  it("offsets later Web organizer pages inside the inactive group", async () => {
    youngOrganizerMock.count.mockResolvedValueOnce(8).mockResolvedValueOnce(3);
    youngOrganizerMock.findMany.mockResolvedValue([]);
    await listYoungOrganizers({ activeFirst: true, page: 3, pageSize: 2 });
    expect(youngOrganizerMock.findMany).toHaveBeenCalledTimes(1);
    expect(youngOrganizerMock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 1, take: 2 }),
    );
  });

  it("gets one organizer by its stable local ID", async () => {
    youngOrganizerMock.findUnique.mockResolvedValue({
      id: "organizer-1",
      name: "学生会",
      normalizedName: "学生会",
    });
    await expect(getYoungOrganizer("organizer-1")).resolves.toMatchObject({
      id: "organizer-1",
      totalCount: 0,
      activeCount: 0,
      upcomingCount: 0,
      historyCount: 0,
    });
  });
});

describe("young public runtime cache", () => {
  it("does not reuse list or detail summaries cached before conflict intervals", async () => {
    const { where, unknownWhere, dateOrderBy } = buildYoungEventListQuery({});
    await cachedCatalogRuntimeData(
      "catalog:young-events-list",
      JSON.stringify({
        where,
        unknownWhere,
        dateOrderBy,
        page: 1,
        pageSize: 20,
      }),
      "https://test.example",
      async () => ({ data: [{ youngId: "42" }], unknownDateCount: 0 }),
    );
    await cachedCatalogRuntimeData(
      "catalog:young-event-detail",
      "42",
      "https://test.example",
      async () => ({ youngId: "42" }),
    );
    youngEventMock.count.mockResolvedValue(1);
    youngEventMock.findMany.mockResolvedValue([RECORD]);
    youngEventMock.findUnique.mockResolvedValue({ ...RECORD, rawJson: {} });
    expect(
      (await listYoungEvents({ pageSize: 20 })).data[0]?.conflictIntervals,
    ).toEqual([]);
    expect((await getYoungEvent("42"))?.conflictIntervals).toEqual([]);
    expect(youngEventMock.findMany).toHaveBeenCalledOnce();
    expect(youngEventMock.findUnique).toHaveBeenCalledOnce();
  });

  it("coalesces equivalent event filters and separates date, pagination and revision keys", async () => {
    youngEventMock.count.mockResolvedValue(1);
    youngEventMock.findMany.mockResolvedValue([RECORD]);
    const input = {
      search: " 读书 ",
      dateFrom: "2026-09-10",
      dateTo: "2026-09-11",
    };
    await Promise.all([
      listYoungEvents(input),
      listYoungEvents({ ...input, search: "读书" }),
    ]);
    expect(youngEventMock.findMany).toHaveBeenCalledTimes(1);
    await listYoungEvents({
      ...input,
      dateFrom: new Date("2026-09-09T16:00:00Z"),
    });
    expect(youngEventMock.findMany).toHaveBeenCalledTimes(1);
    await listYoungEvents({ ...input, page: 2 });
    await listYoungEvents({ ...input, timeBasis: "registration" });
    await listYoungEvents({ ...input, dateTo: "2026-09-12" });
    expect(youngEventMock.findMany).toHaveBeenCalledTimes(4);
    revision.value = "snapshot-2";
    await listYoungEvents(input);
    expect(youngEventMock.findMany).toHaveBeenCalledTimes(5);
  });

  it("caches page and API projections independently", async () => {
    const rawJson = { upstream: true };
    youngEventMock.findUnique.mockResolvedValue({ ...RECORD, rawJson });
    const page = await getYoungEvent("42", "page");
    expect(page).not.toHaveProperty("rawJson");
    expect(youngEventMock.findUnique.mock.calls[0][0].select.rawJson).toBe(
      false,
    );
    expect((await getYoungEvent("42"))?.rawJson).toEqual(rawJson);
    expect(await getYoungEvent("42", "page")).toEqual(page);
    expect(youngEventMock.findUnique).toHaveBeenCalledTimes(2);
  });

  it("returns role-specific organization memberships by source ID", async () => {
    youngEventMock.findUnique.mockResolvedValue({
      ...RECORD,
      rawJson: {},
      organizerId: "legacy-composite",
      organizationMembers: [
        {
          role: "organizer",
          organization: { sourceId: "01", name: "同名组织" },
        },
        {
          role: "organizer",
          organization: { sourceId: "02", name: "同名组织" },
        },
        { role: "sponsor", organization: { sourceId: "03", name: null } },
      ],
    });

    expect(await getYoungEvent("42")).toMatchObject({
      organizerId: "legacy-composite",
      organizers: [
        { sourceId: "01", name: "同名组织" },
        { sourceId: "02", name: "同名组织" },
      ],
      sponsors: [{ sourceId: "03", name: null }],
    });
  });

  it("uses a school's organizing-unit name by the same ID in public detail", async () => {
    youngEventMock.findUnique.mockResolvedValue({
      ...RECORD,
      categoryCode: "0",
      organizationMembers: [
        {
          role: "organizer",
          organization: { sourceId: "2100021", name: null },
        },
        { role: "sponsor", organization: { sourceId: "2100021", name: null } },
        {
          role: "sponsor",
          organization: { sourceId: "2100022", name: "Tree name" },
        },
        {
          role: "organizer",
          organization: { sourceId: "2100023", name: null },
        },
      ],
    });
    youngDirectoryReadMock.mockResolvedValue([
      { sourceId: "2100021", name: "21级000院01班" },
    ]);
    expect(await getYoungEvent("42", "web")).toMatchObject({
      organizers: [
        { sourceId: "2100021", name: "21级000院01班" },
        { sourceId: "2100023", name: null },
      ],
      sponsors: [
        { sourceId: "2100021", name: "21级000院01班" },
        { sourceId: "2100022", name: "Tree name" },
      ],
    });
    expect(youngDirectoryReadMock.mock.calls[0]?.[0].values).toEqual([
      "2100021",
      "2100023",
    ]);
    expect((await getYoungEvent("42"))?.organizers?.[0]?.name).toBe(
      "21级000院01班",
    );
  });

  it("shows the published series and its individual activities in every detail projection", async () => {
    youngEventMock.findUnique.mockImplementation(async ({ where }) => {
      if (where.youngId === "series" && where.categoryCode === "1")
        return { youngId: "series", name: "Series" };
      return {
        ...RECORD,
        youngId: where.youngId,
        categoryCode: where.youngId === "series" ? "1" : "0",
        seriesParentYoungId: where.youngId === "child" ? "series" : null,
      };
    });
    youngEventMock.findMany.mockResolvedValue([
      {
        youngId: "child",
        name: "Weekly practice",
        location: "GH304",
        startAt: null,
        endAt: null,
      },
    ]);
    expect(await getYoungEvent("series", "web")).toMatchObject({
      seriesSessions: [
        { youngId: "child", name: "Weekly practice", location: "GH304" },
      ],
    });
    expect(youngEventMock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { seriesParentYoungId: "series" } }),
    );
    expect(await getYoungEvent("child", "web")).toMatchObject({
      seriesParent: { youngId: "series", name: "Series" },
      seriesSessions: [],
    });
    const childSeries = { seriesParent: { youngId: "series", name: "Series" } };
    expect(await getYoungEvent("child")).toMatchObject(childSeries);
    expect(await getYoungEvent("child", "page")).toMatchObject(childSeries);
  });

  it("caches sanitized detail and categories but not missing detail", async () => {
    youngEventMock.findUnique.mockResolvedValue({
      ...RECORD,
      rawJson: {},
      description: "<script>x</script><p>safe</p>",
    });
    const first = await getYoungEvent("42");
    expect(first?.description).toBe("<p>safe</p>");
    expect(await getYoungEvent("42")).toEqual(first);
    expect(youngEventMock.findUnique).toHaveBeenCalledTimes(1);
    youngEventMock.findUnique.mockResolvedValue(null);
    await getYoungEvent("missing");
    await getYoungEvent("missing");
    expect(youngEventMock.findUnique).toHaveBeenCalledTimes(3);
    youngEventMock.findMany.mockResolvedValue([{ category: "single" }]);
    await listYoungEventCategories();
    await listYoungEventCategories();
    expect(youngEventMock.findMany).toHaveBeenCalledTimes(1);
  });

  it("recalculates source freshness at the time boundary without reloading snapshot facts", async () => {
    vi.useFakeTimers();
    const syncedAt = new Date("2026-09-10T00:00:00Z");
    vi.setSystemTime(new Date("2026-09-11T12:00:00Z"));
    sourceReadMock.mockResolvedValue(syncedAt.getTime());
    expect((await getYoungSourceFreshness()).status).toBe("fresh");
    vi.advanceTimersByTime(1);
    expect((await getYoungSourceFreshness()).status).toBe("stale");
    expect(sourceReadMock).toHaveBeenCalledTimes(1);
  });

  it("caches organizer facts and options while recalculating moving activity counts", async () => {
    vi.useFakeTimers();
    const boundary = new Date("2026-09-10T06:00:00Z");
    vi.setSystemTime(new Date(boundary.getTime() - 1));
    const identity = {
      id: "organizer-1",
      name: "Club",
      normalizedName: "club",
    };
    youngOrganizerMock.count.mockResolvedValue(1);
    youngOrganizerMock.findMany.mockResolvedValue([identity]);
    youngOrganizerMock.findUnique.mockResolvedValue(identity);
    youngEventMock.groupBy.mockImplementation(async ({ where }) => {
      const filter = where.AND[1];
      const count = filter.startAt
        ? Number(filter.startAt.gte <= boundary)
        : filter.endAt
          ? Number(filter.endAt.lte >= boundary)
          : 1;
      return [{ organizerId: identity.id, _count: { _all: count } }];
    });
    expect((await listYoungOrganizers()).data[0]).toMatchObject({
      upcomingCount: 1,
      historyCount: 0,
    });
    vi.advanceTimersByTime(2);
    expect((await listYoungOrganizers()).data[0]).toMatchObject({
      upcomingCount: 0,
      historyCount: 1,
    });
    expect(youngOrganizerMock.findMany).toHaveBeenCalledTimes(1);
    expect(youngEventMock.groupBy).toHaveBeenCalledTimes(6);
    await getYoungOrganizer(identity.id);
    await getYoungOrganizer(identity.id);
    expect(youngOrganizerMock.findUnique).toHaveBeenCalledTimes(1);
    youngDirectoryReadMock.mockResolvedValue([
      { school: true, id: "a,b", name: "School club" },
    ]);
    expect(await listYoungOrganizerOptions()).toContainEqual({
      id: "school:a%2Cb",
      name: "School club",
    });
    await listYoungOrganizerOptions();
    expect(youngDirectoryReadMock).toHaveBeenCalledTimes(1);
    expect(youngOrganizerMock.findMany).toHaveBeenCalledTimes(1);
    await listYoungOrganizers({ activeFirst: true });
    await listYoungOrganizers({ search: "different" });
    expect(youngOrganizerMock.findMany).toHaveBeenCalledTimes(4);
  });
});

test("young-event.shared-public-cache", async () => {
  vi.useFakeTimers();
  const boundary = new Date("2026-09-11T12:00:00Z");
  vi.setSystemTime(boundary);
  const identity = { id: "organizer-1", name: "Club", normalizedName: "club" };
  let changed = false;
  youngEventMock.count.mockResolvedValue(1);
  youngEventMock.findMany.mockImplementation(async (args) =>
    args.distinct
      ? [{ category: changed ? "new category" : "old category" }]
      : [{ ...RECORD, name: changed ? "new event" : "old event" }],
  );
  youngEventMock.findUnique.mockImplementation(async () => ({
    ...RECORD,
    rawJson: {},
    name: changed ? "new event" : "old event",
    description: `<script>unsafe()</script><p>${changed ? "new detail" : "old detail"}</p>`,
  }));
  youngOrganizerMock.findUnique.mockImplementation(async () => ({
    ...identity,
    name: changed ? "New Club" : "Club",
  }));
  youngOrganizerMock.findMany.mockResolvedValue([identity]);
  youngOrganizerMock.count.mockResolvedValue(1);
  sourceReadMock.mockResolvedValue(new Date("2026-09-10T00:00:00Z").getTime());
  youngEventMock.groupBy.mockImplementation(async ({ where }) => {
    const filter = where.AND[1];
    const count = filter.startAt
      ? Number(filter.startAt.gte <= boundary)
      : filter.endAt
        ? Number(filter.endAt.lte > boundary)
        : 1;
    return [{ organizerId: identity.id, _count: { _all: count } }];
  });
  const readFacts = async () => ({
    list: await listYoungEvents({ search: "event" }),
    detail: await getYoungEvent("42"),
    categories: await listYoungEventCategories(),
    organizer: await getYoungOrganizer(identity.id),
  });
  const first = await readFacts();
  expect(first.detail?.description).toBe("<p>old detail</p>");
  expect(first.list.data[0].name).toBe("old event");
  expect((await getYoungSourceFreshness()).status).toBe("fresh");
  expect((await listYoungOrganizers()).data[0]).toMatchObject({
    upcomingCount: 1,
    historyCount: 0,
  });
  changed = true;
  expect(await readFacts()).toEqual(first);
  expect(youngEventMock.findUnique).toHaveBeenCalledTimes(1);
  expect(youngOrganizerMock.findUnique).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1);
  expect((await getYoungSourceFreshness()).status).toBe("stale");
  expect(sourceReadMock).toHaveBeenCalledTimes(1);
  expect((await listYoungOrganizers()).data[0]).toMatchObject({
    upcomingCount: 0,
    historyCount: 1,
  });
  revision.value = "snapshot-2";
  const next = await readFacts();
  expect(next.list.data[0].name).toBe("new event");
  expect(next.detail?.description).toBe("<p>new detail</p>");
  expect(next.categories).toEqual(["new category"]);
  expect(next.organizer?.name).toBe("New Club");
  expect(youngEventMock.findUnique).toHaveBeenCalledTimes(2);
  expect(youngOrganizerMock.findUnique).toHaveBeenCalledTimes(2);
});

test("rendering-and-cache.cacheable-public-pages-10", async () => {
  const {
    loadYoungEventsPage,
    loadYoungCalendarPage,
    loadYoungOrganizerDetailPage,
  } = await import("@/features/young/server/young-page-load");
  const { resolvePublicSsrMode } = await import(
    "@/lib/cloudflare/public-ssr-gateway"
  );
  const { resolveCatalogListPublicSsrMode } = await import(
    "@/features/catalog/lib/catalog-list-query"
  );
  vi.useFakeTimers();
  vi.setSystemTime("2026-09-10T00:00:00Z");
  youngEventMock.count.mockResolvedValue(1);
  youngEventMock.findMany.mockImplementation(async (args) =>
    args.distinct ? [{ category: "单次项目" }] : [RECORD],
  );
  youngOrganizerMock.findMany.mockResolvedValue([
    { id: "organizer-1", name: "学生会", normalizedName: "学生会" },
  ]);
  youngOrganizerMock.findUnique.mockResolvedValue({
    id: "organizer-1",
    name: "学生会",
    normalizedName: "学生会",
  });
  const event = (path: string) => ({
    locals: { locale: "zh-cn" as const },
    url: new URL(path, "https://test.example"),
    request: new Request(new URL(path, "https://test.example"), {
      headers: { accept: "text/html" },
    }),
  });
  for (const [path, load] of [
    ["/catalog/young-events?module=美&search=读书", loadYoungEventsPage],
    [
      "/catalog/young-events/calendar?view=day&date=2026-09-10&module=美",
      loadYoungCalendarPage,
    ],
    [
      "/catalog/young-events/organizers/organizer-1?page=2",
      (input: ReturnType<typeof event>) =>
        loadYoungOrganizerDetailPage({ ...input, organizerId: "organizer-1" }),
    ],
  ] as const) {
    resetPublicRuntimeCacheForTest();
    youngEventMock.findMany.mockClear();
    youngEventMock.count.mockClear();
    calendarReadMock.mockClear();
    const readMock = path.includes("/calendar?")
      ? calendarReadMock
      : youngEventMock.findMany;
    const input = event(path);
    expect(
      resolvePublicSsrMode(input.request, resolveCatalogListPublicSsrMode),
    ).toBeNull();
    const first = await load(input);
    const reads = readMock.mock.calls.length;
    const counts = youngEventMock.count.mock.calls.length;
    expect(reads).toBeGreaterThan(0);
    expect(await load(input)).toEqual(first);
    expect(readMock).toHaveBeenCalledTimes(reads);
    expect(youngEventMock.count).toHaveBeenCalledTimes(counts);
    revision.value += "-new";
    await load(input);
    expect(readMock.mock.calls.length).toBeGreaterThan(reads);
  }
  resetPublicRuntimeCacheForTest();
  youngEventMock.findMany.mockClear();
  await loadYoungEventsPage(event("/catalog/young-events?module=美"));
  const before = youngEventMock.findMany.mock.calls.length;
  await loadYoungEventsPage(event("/catalog/young-events?module=智"));
  expect(youngEventMock.findMany.mock.calls.length).toBeGreaterThan(before);
  expect(youngEventMock.findMany).toHaveBeenLastCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ module: "智" }),
    }),
  );
});

describe("compact public Young calendar facts", () => {
  const input = {
    dateFrom: "2026-09-10",
    dateTo: "2026-09-10",
    search: "读书",
  };
  const event = {
    youngId: "42",
    name: "秋日读书会",
    location: "东区图书馆",
    sourceMissing: false,
    startAt: "2026-09-10T14:00:00+08:00",
    endAt: null,
    applyStartAt: null,
    applyEndAt: null,
  };
  it("does not reuse cached calendar facts without occupied intervals", async () => {
    const { where, unknownWhere, dateOrderBy } =
      buildYoungEventListQuery(input);
    await cachedCatalogRuntimeData(
      "catalog:young-events-list",
      JSON.stringify({
        shape: "calendar-v1",
        where,
        unknownWhere,
        dateOrderBy,
      }),
      "https://test.example",
      async () => ({ data: [event], unknownDateCount: 0 }),
    );
    const current = { ...event, conflictIntervals: [] };
    calendarReadMock.mockResolvedValue({
      data: [current],
      unknownDateCount: 0,
    });
    expect((await listYoungCalendarEvents(input)).data).toEqual([current]);
    expect(calendarReadMock).toHaveBeenCalledOnce();
  });
  it("returns every calendar row without constructing a Prisma read", async () => {
    const data = Array.from({ length: 205 }, (_, index) => ({
      ...event,
      youngId: String(index),
    }));
    calendarReadMock.mockResolvedValue({ data, unknownDateCount: 7 });
    const result = await listYoungCalendarEvents(input);
    expect(result).toEqual({
      data,
      unknownDateCount: 7,
      source: { status: "unknown", lastSyncedAt: null },
    });
    expect(calendarReadMock).toHaveBeenCalledOnce();
    expect(youngEventMock.findMany).not.toHaveBeenCalled();
    expect(youngEventMock.count).not.toHaveBeenCalled();
  });
  it("isolates calendar facts from full lists and invalidates changed filters, basis, and revisions", async () => {
    calendarReadMock.mockResolvedValue({ data: [event], unknownDateCount: 1 });
    youngEventMock.findMany.mockResolvedValue([RECORD]);
    youngEventMock.count.mockResolvedValue(1);
    await listYoungCalendarEvents(input);
    await listYoungCalendarEvents({ ...input, search: " 读书 " });
    expect(calendarReadMock).toHaveBeenCalledTimes(1);
    const full = await listYoungEvents({ ...input, pageSize: 100 });
    expect(full.data[0]).toHaveProperty("contactName", "张三");
    expect(youngEventMock.findMany).toHaveBeenCalledOnce();
    await listYoungCalendarEvents({ ...input, organizerId: "other" });
    expect(calendarReadMock).toHaveBeenCalledTimes(2);
    await listYoungCalendarEvents({ ...input, timeBasis: "registration" });
    expect(calendarReadMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dateRange: expect.objectContaining({ timeBasis: "registration" }),
      }),
    );
    revision.value = "snapshot-2";
    calendarReadMock.mockResolvedValue({
      data: [{ ...event, name: "Updated" }],
      unknownDateCount: 1,
    });
    expect((await listYoungCalendarEvents(input)).data[0]?.name).toBe(
      "Updated",
    );
    expect(calendarReadMock).toHaveBeenCalledTimes(4);
  });
  it("does not retain a failed range", async () => {
    calendarReadMock.mockRejectedValueOnce(new Error("unavailable"));
    await expect(listYoungCalendarEvents(input)).rejects.toThrow("unavailable");
    calendarReadMock.mockResolvedValue({ data: [], unknownDateCount: 0 });
    await expect(listYoungCalendarEvents(input)).resolves.toMatchObject({
      data: [],
      unknownDateCount: 0,
    });
    expect(calendarReadMock).toHaveBeenCalledTimes(2);
  });
});
