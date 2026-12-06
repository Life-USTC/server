import { findSectionDetailByJwId } from "@/features/catalog/server/course-section-queries";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import {
  jsonToolResult,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import { searchSectionsForMcpTool } from "./course-search-section-tool";

type McpModeInput = Parameters<typeof resolveMcpMode>[0];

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
  ...input
}: import("@/features/catalog/server/course-section-filter-types").SectionListFilters & {
  page: number;
  limit: number;
  locale?: AppLocale;
  mode?: McpModeInput;
}) {
  return jsonToolResult(
    await searchSectionsForMcpTool({
      ...input,
      locale: locale ?? DEFAULT_LOCALE,
    }),
    { mode: resolveMcpMode(mode) },
  );
}
