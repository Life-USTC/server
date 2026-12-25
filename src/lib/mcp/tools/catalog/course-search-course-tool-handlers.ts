import type { CourseListFilters } from "@/features/catalog/server/course-section-filter-types";
import {
  findCourseDetailByJwId,
  listCourseSummaries,
} from "@/features/catalog/server/course-section-queries";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import {
  jsonToolResult,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";

type McpModeInput = Parameters<typeof resolveMcpMode>[0];

export async function searchCoursesTool({
  page,
  limit,
  locale,
  mode,
  ...filters
}: CourseListFilters & {
  page: number;
  limit: number;
  locale?: AppLocale;
  mode?: McpModeInput;
}) {
  const result = await listCourseSummaries({
    filters,
    locale: locale ?? DEFAULT_LOCALE,
    pagination: { page, pageSize: limit },
  });
  return jsonToolResult(result, { mode: resolveMcpMode(mode) });
}

export async function getCourseByJwIdTool({
  jwId,
  locale,
  mode,
}: {
  jwId: number;
  locale?: AppLocale;
  mode?: McpModeInput;
}) {
  const course = await findCourseDetailByJwId(jwId, locale ?? DEFAULT_LOCALE);

  return jsonToolResult(
    {
      success: Boolean(course),
      ...(course
        ? {
            sectionCount: course._count.sections,
            hint:
              (locale ?? DEFAULT_LOCALE) === "zh-cn"
                ? "用 catalog_course_section_list 传 jwId 查看全部历史班级，或用 catalog_section_search 按学期筛选有效班级。"
                : "Use catalog_course_section_list with jwId for complete history or catalog_section_search with courseJwId and semesterId for active sections.",
          }
        : {
            error: "not_found",
            message: "Course not found",
            hint: "Use catalog_course_search to find a valid course jwId.",
          }),
      found: Boolean(course),
      course,
    },
    {
      mode: resolveMcpMode(mode),
    },
  );
}
