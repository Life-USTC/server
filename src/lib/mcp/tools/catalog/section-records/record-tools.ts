import * as z from "zod";
import { CATALOG_MAX_PAGE } from "@/features/catalog/lib/catalog-list-query";
import { listExamsBySectionJwId } from "@/features/catalog/server/course-section-queries";
import {
  getSectionSchedulesByJwId,
  listPublicSchedules,
} from "@/features/catalog/server/schedule-read-model";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  flexDateInputSchema,
  jsonToolResult,
  mcpLocaleInputSchema,
  mcpModeInputSchema,
  parseMcpDateRange,
} from "@/lib/mcp/tools/_shared/helpers";
import { sectionNotFoundToolResult } from "@/lib/mcp/tools/_shared/section-tool-shared";

export function registerSectionRecordTools(server: McpToolRegistrar) {
  server.registerTool(
    "catalog_schedule_list",
    {
      description:
        "Query public schedules across sections by section, teacher, room, weekday, and date range. " +
        "Use workspace_schedule_list for your saved sections only.",
      inputSchema: {
        sectionId: z.number().int().positive().optional(),
        sectionJwId: z.number().int().positive().optional(),
        sectionCode: z.string().trim().min(1).optional(),
        teacherId: z.number().int().positive().optional(),
        teacherCode: z.string().trim().min(1).optional(),
        roomId: z.number().int().positive().optional(),
        roomJwId: z.number().int().positive().optional(),
        weekday: z.number().int().min(1).max(7).optional(),
        dateFrom: flexDateInputSchema
          .optional()
          .describe("Earliest schedule date/time (inclusive)."),
        dateTo: flexDateInputSchema
          .optional()
          .describe("Latest schedule date/time (inclusive)."),
        page: z.number().int().min(1).max(CATALOG_MAX_PAGE).default(1),
        limit: z.number().int().min(1).max(100).default(20),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    async ({ dateFrom, dateTo, page, limit, locale, mode, ...filters }) => {
      const dates = parseMcpDateRange({ dateFrom, dateTo });
      if (!dates.ok) return dates.result;
      return jsonToolResult(
        await listPublicSchedules({
          filters: {
            ...filters,
            dateFrom: dates.dateFrom,
            dateTo: dates.dateTo,
          },
          locale,
          page,
          pageSize: limit,
        }),
        { mode },
      );
    },
  );

  server.registerTool(
    "catalog_section_schedule_list",
    {
      description:
        "Schedules for one section by JW ID, ordered by date/start time. Use dateFrom/dateTo for a week or date window.",
      inputSchema: {
        sectionJwId: z.number().int().positive(),
        dateFrom: flexDateInputSchema
          .optional()
          .describe(
            "Earliest schedule date (inclusive). Accepts YYYY-MM-DD or ISO 8601 with offset.",
          ),
        dateTo: flexDateInputSchema
          .optional()
          .describe(
            "Latest schedule date (inclusive). Accepts YYYY-MM-DD or ISO 8601 with offset.",
          ),
        limit: z.number().int().min(1).max(200).default(100),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    async ({ sectionJwId, dateFrom, dateTo, limit, locale, mode }) => {
      const dates = parseMcpDateRange({ dateFrom, dateTo });
      if (!dates.ok) return dates.result;
      const result = await getSectionSchedulesByJwId({
        dateFrom: dates.dateFrom,
        dateTo: dates.dateTo,
        includeSection: mode === "full",
        limit,
        locale,
        sectionJwId,
      });
      if (!result.found) return sectionNotFoundToolResult(sectionJwId, mode);
      return jsonToolResult(
        {
          found: true,
          section: result.section,
          schedules: result.schedules,
        },
        { mode },
      );
    },
  );

  server.registerTool(
    "catalog_section_exam_list",
    {
      description: "Exams for one section by JW ID, including batch and rooms.",
      inputSchema: {
        sectionJwId: z.number().int().positive(),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    async ({ sectionJwId, locale, mode }) => {
      const result = await listExamsBySectionJwId(sectionJwId, locale);
      return result
        ? jsonToolResult(
            { found: true, section: result.section, exams: result.exams },
            { mode },
          )
        : sectionNotFoundToolResult(sectionJwId, mode);
    },
  );
}
