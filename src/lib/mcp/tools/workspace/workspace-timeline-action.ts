import { listUserCalendarEvents } from "@/features/calendar/server/calendar-events";
import type { AnchorTimeInput } from "@/lib/mcp/tools/_shared/helper-schemas";
import {
  getTodayBounds,
  getUserId,
  jsonToolResult,
  type McpModeInput,
  parseOptionalMcpDate,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";
import { fullCalendarEvent } from "./event-summary-collections";

type ToolExtra = { http?: { authInfo?: Parameters<typeof getUserId>[0] } };

export async function getMySevenDaysTimelineAction(
  {
    locale,
    atTime,
    mode,
  }: { locale: string; atTime?: AnchorTimeInput; mode?: McpModeInput },
  extra: ToolExtra,
) {
  const resolvedMode = resolveMcpMode(mode);
  const userId = getUserId(extra.http?.authInfo);
  const atTimeDate = parseOptionalMcpDate("atTime", atTime, {
    dateOnlyAsShanghaiStart: true,
  });
  if (!atTimeDate.ok) {
    return atTimeDate.result;
  }
  const { todayStart } = getTodayBounds(atTimeDate.value);
  const windowEnd = new Date(todayStart.getTime() + 7 * 24 * 60 * 60 * 1000);
  const events = await listUserCalendarEvents(userId, {
    locale,
    dateFrom: todayStart,
    dateTo: windowEnd,
    sectionContext: resolvedMode === "full" ? "full" : "compact",
  });

  return jsonToolResult(
    {
      range: {
        from: toShanghaiIsoString(todayStart),
        to: toShanghaiIsoString(windowEnd),
      },
      total: events.length,
      events: events.map(fullCalendarEvent),
    },
    { mode: resolvedMode },
  );
}
