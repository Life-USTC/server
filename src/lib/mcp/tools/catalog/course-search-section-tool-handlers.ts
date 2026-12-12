import { findSectionDetailByJwId } from "@/features/catalog/server/course-section-queries";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import {
  jsonToolResult,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import { searchSectionsForMcpTool } from "./course-search-section-tool";

type McpModeInput = Parameters<typeof resolveMcpMode>[0];

function omitLocalizedAliases<
  T extends { namePrimary: string; nameSecondary: string | null },
>({ namePrimary: _primary, nameSecondary: _secondary, ...label }: T) {
  return label;
}

export async function getSectionByJwIdTool({
  jwId,
  locale,
  mode,
}: {
  jwId: number;
  locale?: AppLocale;
  mode?: McpModeInput;
}) {
  const section = await findSectionDetailByJwId(jwId, locale ?? DEFAULT_LOCALE);

  if (!section) {
    return jsonToolResult({
      success: false,
      error: "not_found",
      found: false,
      message: `Section ${jwId} was not found`,
      hint: "Use catalog_section_search to find a valid section jwId, or catalog_section_match_preview if you only have a section code.",
    });
  }

  return jsonToolResult(
    {
      found: true,
      section,
    },
    {
      mode: resolveMcpMode(mode),
    },
  );
}

export async function searchSectionsTool({
  courseId,
  courseJwId,
  semesterId,
  semesterJwId,
  campusId,
  departmentId,
  teacherId,
  teacherCode,
  ids,
  jwIds,
  search,
  page,
  limit,
  locale,
  mode,
}: {
  courseId?: number;
  courseJwId?: number;
  semesterId?: number;
  semesterJwId?: number;
  campusId?: number;
  departmentId?: number;
  teacherId?: number;
  teacherCode?: string;
  ids?: number[];
  jwIds?: number[];
  search?: string;
  page: number;
  limit: number;
  locale?: AppLocale;
  mode?: McpModeInput;
}) {
  const result = await searchSectionsForMcpTool({
    campusId,
    courseId,
    courseJwId,
    departmentId,
    ids,
    jwIds,
    limit,
    locale: locale ?? DEFAULT_LOCALE,
    page,
    search,
    semesterId,
    semesterJwId,
    teacherCode,
    teacherId,
  });
  if (mode === "full") return jsonToolResult(result, { mode });

  return jsonToolResult({
    ...result,
    data: result.data.map((section) => ({
      ...section,
      course: omitLocalizedAliases(section.course),
      campus: section.campus && omitLocalizedAliases(section.campus),
      teachers: section.teachers.map(omitLocalizedAliases),
    })),
  });
}
