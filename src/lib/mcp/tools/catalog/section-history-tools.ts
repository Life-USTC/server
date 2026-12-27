import * as z from "zod";
import { catalogId } from "@/features/catalog/lib/catalog-advanced-filters";
import { CATALOG_MAX_PAGE } from "@/features/catalog/lib/catalog-list-query";
import {
  listSectionHistory,
  type SectionHistoryScope,
} from "@/features/catalog/server/section-history-read-model";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  jsonToolResult,
  mcpLocaleInputSchema,
  mcpModeInputSchema,
} from "@/lib/mcp/tools/_shared/helpers";
import { sectionListToolResult } from "./course-search-section-tool-handlers";

const historyInput = z.strictObject({
  page: z.number().int().min(1).max(CATALOG_MAX_PAGE).default(1),
  limit: z.number().int().min(1).max(100).default(20),
  locale: mcpLocaleInputSchema,
  mode: mcpModeInputSchema,
});

async function history(
  scope: SectionHistoryScope,
  { page, limit, locale, mode }: z.output<typeof historyInput>,
) {
  const result = await listSectionHistory({
    scope,
    locale,
    pagination: { page, pageSize: limit },
  });
  if (!result)
    return jsonToolResult({
      success: false,
      found: false,
      error: "not_found",
      message:
        scope.kind === "course" ? "Course not found" : "Teacher not found",
      hint: `Use catalog_${scope.kind}_search to find a valid ${scope.kind}.`,
    });
  return sectionListToolResult(result, mode);
}

export function registerSectionHistoryTools(server: McpToolRegistrar) {
  server.registerTool(
    "catalog_course_section_list",
    {
      description:
        "List all teaching sections for a course by course jwId, including retired offerings. Newest semesters first. Use page and limit to continue.",
      inputSchema: historyInput.extend({ jwId: catalogId }),
    },
    (args) => history({ kind: "course", jwId: args.jwId }, args),
  );
  server.registerTool(
    "catalog_teacher_section_list",
    {
      description:
        "List all sections taught by a teacher by teacher id, including retired offerings. Newest semesters first. Use page and limit to continue.",
      inputSchema: historyInput.extend({ id: catalogId }),
    },
    (args) => history({ kind: "teacher", id: args.id }, args),
  );
}
