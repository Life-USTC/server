import type { SectionSummaryDto } from "@/features/catalog/lib/academic-section-list-response-schemas";
import type { SectionListFilters } from "@/features/catalog/server/course-section-filter-types";
import {
  findSectionDetailByJwId,
  listSectionSummaries,
} from "@/features/catalog/server/course-section-queries";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import {
  jsonToolResult,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import type { PaginatedResponse } from "@/lib/pagination";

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
  mode,
  locale,
  page,
  limit,
  ...filters
}: SectionListFilters & {
  page: number;
  limit: number;
  locale?: AppLocale;
  mode?: McpModeInput;
}) {
  const result = await listSectionSummaries({
    filters,
    locale: locale ?? DEFAULT_LOCALE,
    pagination: { page, pageSize: limit },
  });
  return sectionListToolResult(result, mode);
}

export function sectionListToolResult(
  result: PaginatedResponse<SectionSummaryDto & { retiredAt?: string | null }>,
  mode?: McpModeInput,
) {
  if (mode === "full") return jsonToolResult(result, { mode });

  // Keep the history-only retirement field local to these rows. The generic
  // section projection also serves nested schedules and personal calendars.
  const data = result.data.map((section) => ({
    id: section.id,
    jwId: section.jwId,
    code: section.code,
    campusId: section.campusId,
    openDepartmentId: section.openDepartmentId,
    ...(section.retiredAt !== undefined
      ? { retiredAt: section.retiredAt }
      : {}),
    course: omitLocalizedAliases(section.course),
    semester: section.semester,
    campus: section.campus && {
      id: section.campus.id,
      nameCn: section.campus.nameCn,
      nameEn: section.campus.nameEn,
    },
    teachers: section.teachers.map(omitLocalizedAliases),
  }));
  return jsonToolResult(
    { data, pagination: result.pagination },
    { mode: "full" },
  );
}
