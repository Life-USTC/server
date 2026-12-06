import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPublicRuntimeCacheForTest } from "@/lib/public-runtime-cache";

const {
  getCatalogDetailCacheRevisionMock,
  paginatedCourseQueryMock,
  paginatedTeacherQueryMock,
  paginatedSectionSummaryQueryMock,
} = vi.hoisted(() => ({
  getCatalogDetailCacheRevisionMock: vi.fn(async () => "revision-1"),
  paginatedTeacherQueryMock: vi.fn(async () => ({
    data: [],
    pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
  })),
  paginatedSectionSummaryQueryMock: vi.fn(async () => ({
    data: [],
    pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
  })),
  paginatedCourseQueryMock: vi.fn(async () => ({
    data: [],
    pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
  })),
}));

vi.mock("@/features/catalog/server/academic-paginated-queries", () => ({
  paginatedCourseQuery: paginatedCourseQueryMock,
  paginatedTeacherQuery: paginatedTeacherQueryMock,
  paginatedSectionSummaryQuery: paginatedSectionSummaryQueryMock,
}));

vi.mock("@/features/catalog/server/catalog-detail-cache-revision", () => ({
  getCatalogDetailCacheRevision: getCatalogDetailCacheRevisionMock,
}));

describe("shared catalog list read cache", () => {
  beforeEach(() => {
    paginatedCourseQueryMock.mockClear();
    paginatedTeacherQueryMock.mockClear();
    paginatedSectionSummaryQueryMock.mockClear();
    getCatalogDetailCacheRevisionMock.mockReset();
    getCatalogDetailCacheRevisionMock.mockResolvedValue("revision-1");
    resetPublicRuntimeCacheForTest();
  });

  it("isolates in-isolate entries by materialization revision", async () => {
    const { listCourseSummaries } = await import(
      "@/features/catalog/server/course-summary-read-model"
    );

    await listCourseSummaries({
      filters: {},
      locale: "zh-cn",
      pagination: { page: 1, pageSize: 20 },
    });
    getCatalogDetailCacheRevisionMock.mockResolvedValue("revision-2");
    await listCourseSummaries({
      filters: {},
      locale: "zh-cn",
      pagination: { page: 1, pageSize: 20 },
    });

    expect(paginatedCourseQueryMock).toHaveBeenCalledTimes(2);
  });

  it("shares one canonical entry across callers", async () => {
    const { listCourseSummaries } = await import(
      "@/features/catalog/server/course-summary-read-model"
    );

    await listCourseSummaries({
      filters: { categoryId: 7, search: "math" },
      locale: "zh-cn",
      pagination: { page: 1, pageSize: 20 },
    });
    await listCourseSummaries({
      filters: { search: "math", categoryId: 7 },
      locale: "zh-cn",
      pagination: { page: 1, pageSize: 20 },
    });

    expect(paginatedCourseQueryMock).toHaveBeenCalledTimes(1);
  });

  it("reuses Web teacher and section results for equivalent API filters", async () => {
    const { listTeacherTableSummaries, listSectionTableSummaries } =
      await import("@/features/catalog/server/catalog-table-read-model");
    const { listTeacherSummaries } = await import(
      "@/features/catalog/server/teacher-summary-read-model"
    );
    const { listSectionSummaries } = await import(
      "@/features/catalog/server/section-summary-read-model"
    );
    const pagination = { page: 1, pageSize: 20 };
    await listTeacherTableSummaries({
      filters: { departmentId: "7", search: "math" },
      pagination,
    });
    await listTeacherSummaries({
      filters: { search: "math", departmentId: 7 },
      pagination,
    });
    await listSectionTableSummaries({
      filters: { teacherId: "7", search: "math" },
      pagination,
    });
    await listSectionSummaries({
      filters: { search: "math", teacherId: 7 },
      pagination,
    });
    expect(paginatedTeacherQueryMock).toHaveBeenCalledTimes(1);
    expect(paginatedSectionSummaryQueryMock).toHaveBeenCalledTimes(1);
  });

  it("isolates locale, filters, and pagination", async () => {
    const { listCourseSummaries } = await import(
      "@/features/catalog/server/course-summary-read-model"
    );

    await Promise.all([
      listCourseSummaries({
        filters: { search: "math" },
        locale: "zh-cn",
        pagination: { page: 1, pageSize: 20 },
      }),
      listCourseSummaries({
        filters: { search: "math" },
        locale: "en-us",
        pagination: { page: 1, pageSize: 20 },
      }),
      listCourseSummaries({
        filters: { search: "physics" },
        locale: "zh-cn",
        pagination: { page: 2, pageSize: 20 },
      }),
    ]);

    expect(paginatedCourseQueryMock).toHaveBeenCalledTimes(3);
  });
});
