import { z } from "zod";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  anchorTimeInputSchema,
  mcpLocaleInputSchema,
  mcpModeInputSchema,
} from "@/lib/mcp/tools/_shared/helpers";
import { getMyOverviewAction } from "@/lib/mcp/tools/workspace/workspace-overview-action";
import { getMySevenDaysTimelineAction } from "@/lib/mcp/tools/workspace/workspace-timeline-action";

export function registerWorkspaceOverviewTools(server: McpToolRegistrar) {
  server.registerTool(
    "workspace_overview_get",
    {
      description:
        "Counts and top samples of pending todos, homeworks, today's schedules, and upcoming exams. " +
        "Lighter than workspace_snapshot_get. Pass atTime to anchor to a specific day.",
      inputSchema: {
        locale: mcpLocaleInputSchema,
        atTime: anchorTimeInputSchema
          .optional()
          .describe(
            "Override the current time with Unix milliseconds, a campus date, or an ISO 8601 datetime.",
          ),
        homeworkWindowDays: z
          .number()
          .int()
          .min(1)
          .max(90)
          .optional()
          .describe("Homework and due-todo lookahead window in days."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe("Maximum sample count for each overview group."),
        mode: mcpModeInputSchema,
      },
    },
    getMyOverviewAction,
  );

  server.registerTool(
    "workspace_calendar_timeline_get",
    {
      description:
        "Next 7 days of unified calendar events (schedules, homework deadlines, exams, todos). " +
        "Pass atTime to anchor the window start; default is today (Asia/Shanghai).",
      inputSchema: {
        locale: mcpLocaleInputSchema,
        atTime: anchorTimeInputSchema
          .optional()
          .describe(
            "Override the start of the 7-day window. Defaults to today in Asia/Shanghai. Accepts Unix milliseconds, YYYY-MM-DD, or ISO 8601 with offset.",
          ),
        mode: mcpModeInputSchema,
      },
    },
    getMySevenDaysTimelineAction,
  );
}
