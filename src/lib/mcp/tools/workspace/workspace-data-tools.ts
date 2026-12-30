import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import { registerWorkspaceHomeworkTools } from "@/lib/mcp/tools/workspace/workspace-homework-tools";
import { registerWorkspaceOverviewTools } from "@/lib/mcp/tools/workspace/workspace-overview-tools";
import { registerWorkspaceScheduleTools } from "@/lib/mcp/tools/workspace/workspace-schedule-tools";

export function registerWorkspaceDataTools(server: McpToolRegistrar) {
  registerWorkspaceHomeworkTools(server);
  registerWorkspaceScheduleTools(server);
  registerWorkspaceOverviewTools(server);
}
