import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import { registerCalendarEventTools } from "@/lib/mcp/tools/workspace/calendar-event-tools";
import { registerCalendarSectionTools } from "@/lib/mcp/tools/workspace/calendar-section-tools";
import { registerCalendarSubscriptionTools } from "@/lib/mcp/tools/workspace/calendar-subscription-tools";

export function registerCalendarTools(server: McpToolRegistrar) {
  registerCalendarSubscriptionTools(server);
  registerCalendarSectionTools(server);
  registerCalendarEventTools(server);
}
