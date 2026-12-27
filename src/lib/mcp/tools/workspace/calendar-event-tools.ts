import { listUserCalendarEvents } from "@/features/calendar/server/calendar-events";
import { parsePersonalCalendarRange } from "@/features/calendar/server/personal-calendar-range";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  flexDateInputSchema,
  getUserId,
  jsonToolResult,
  mcpLocaleInputSchema,
  mcpModeInputSchema,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import { fullCalendarEvent } from "./event-summary-collections";

export function registerCalendarEventTools(server: McpToolRegistrar) {
  server.registerTool(
    "workspace_calendar_event_list",
    {
      description:
        "Unified personal calendar events (schedules, homework deadlines, exams, todos, saved Young activities) filtered by date range. " +
        "Supply both date bounds or neither, at most 366 days. Use workspace_calendar_timeline_get for a no-date-required 7-day window.",
      inputSchema: {
        dateFrom: flexDateInputSchema
          .optional()
          .describe(
            "Start of the date range (inclusive). Accepts YYYY-MM-DD or ISO 8601 with offset.",
          ),
        dateTo: flexDateInputSchema
          .optional()
          .describe(
            "End of the date range (inclusive). Accepts YYYY-MM-DD or ISO 8601 with offset.",
          ),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    async ({ dateFrom, dateTo, locale, mode }, extra) => {
      let range: ReturnType<typeof parsePersonalCalendarRange>;
      try {
        range = parsePersonalCalendarRange({ dateFrom, dateTo });
      } catch {
        return jsonToolResult({
          success: false,
          error: "invalid_range",
          message:
            "Supply both dates or neither; range must be valid, ordered and at most 366 days.",
        });
      }
      const resolvedMode = resolveMcpMode(mode);
      const events = await listUserCalendarEvents(
        getUserId(extra.http?.authInfo),
        {
          locale,
          ...range,
          sectionContext: resolvedMode === "full" ? "full" : "compact",
        },
      );
      return jsonToolResult(
        {
          events: events.map(fullCalendarEvent),
        },
        { mode: resolvedMode },
      );
    },
  );
}
