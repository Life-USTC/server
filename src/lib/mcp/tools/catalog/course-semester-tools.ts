import * as z from "zod";
import { CATALOG_MAX_PAGE } from "@/features/catalog/lib/catalog-list-query";
import { getCachedCurrentSemester } from "@/features/catalog/server/academic-metadata-read-model";
import { listProtocolSemesters } from "@/features/catalog/server/public-semester-reader";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  jsonToolResult,
  mcpModeInputSchema,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";

export function registerCourseSemesterTools(server: McpToolRegistrar) {
  server.registerTool(
    "catalog_semester_list",
    {
      description:
        "List semesters with pagination. Use catalog_semester_current when you only need the active term.",
      inputSchema: {
        page: z.number().int().min(1).max(CATALOG_MAX_PAGE).default(1),
        limit: z.number().int().min(1).max(100).default(20),
        mode: mcpModeInputSchema,
      },
    },
    async ({ page, limit, mode }) => {
      const result = await listProtocolSemesters({ page, pageSize: limit });

      return jsonToolResult(result, {
        mode: resolveMcpMode(mode),
      });
    },
  );

  server.registerTool(
    "catalog_semester_current",
    {
      description:
        "Get the semester active today. Use its id to constrain section-code matching and section search.",
      inputSchema: {
        mode: mcpModeInputSchema,
      },
    },
    async ({ mode }) => {
      const semester = await getCachedCurrentSemester(new Date());

      return jsonToolResult(
        {
          success: Boolean(semester),
          ...(semester
            ? {}
            : { error: "not_found", message: "Semester not found" }),
          found: Boolean(semester),
          semester,
        },
        {
          mode: resolveMcpMode(mode),
        },
      );
    },
  );
}
