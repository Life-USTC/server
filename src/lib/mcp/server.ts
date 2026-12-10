import { McpServer } from "@modelcontextprotocol/server";
import {
  GRAPHQL_OPERATION_PROMPT_NAME,
  registerGraphqlPrompts,
} from "@/lib/graphql/prompts";
import { registerGraphqlResources } from "@/lib/graphql/resources";
import { registerBusTools } from "@/lib/mcp/tools/bus/bus-tools";
import { registerCourseTools } from "@/lib/mcp/tools/catalog/course-tools";
import { registerRoomMapTools } from "@/lib/mcp/tools/catalog/room-map-tools";
import { registerSectionDataTools } from "@/lib/mcp/tools/catalog/section-data-tools";
import { registerWeatherTools } from "@/lib/mcp/tools/catalog/weather-tools";
import { registerYoungEventTools } from "@/lib/mcp/tools/catalog/young-event-tools";
import { registerCommentTools } from "@/lib/mcp/tools/community/comment-tools";
import { registerDescriptionTools } from "@/lib/mcp/tools/community/description-tools";
import { registerGraphqlOperationTool } from "@/lib/mcp/tools/graphql/graphql-operation-tool";
import { registerUploadTools } from "@/lib/mcp/tools/uploads/upload-tools";
import { registerCalendarTools } from "@/lib/mcp/tools/workspace/calendar-tools";
import { registerProfileTools } from "@/lib/mcp/tools/workspace/profile-tools";
import { registerWorkspaceDataTools } from "@/lib/mcp/tools/workspace/workspace-data-tools";
import { registerWorkspaceTools } from "@/lib/mcp/tools/workspace/workspace-tools";
import {
  assertRegisteredMcpToolMetadata,
  installMcpToolDescriptorDefaults,
} from "./tool-descriptors";
import { registerYoungWorkspaceTools } from "./tools/workspace/young-workspace-tools";

const SERVER_INSTRUCTIONS = [
  "Start broad personal queries with workspace_snapshot_get or workspace_overview_get. For a next class or bus, use workspace_schedule_next or catalog_bus_departure_next.",
  "If subscriptions.totalCount exceeds currentSemesterCount, find past terms with workspace_subscription_list and use semesterId on workspace homework, schedule or exam lists.",
  "For courses, sections and teachers, pass search to the relevant catalog tool. For campus links, pass query. Start with a small limit and follow pagination for more matches. Use stable IDs for detail calls.",
  "Use default mode for compact results and full for extra fields. Locale defaults to zh-cn and omitted atTime uses the server clock (Asia/Shanghai for campus dates). Keep private calendar credentials and feed URLs in Life@USTC.",
  "Before workspace_subscription_import, preview with catalog_section_match_preview and reuse its codes and semesterId (current semester by default). Import changes Life@USTC subscriptions only. Confirm any mutation with the user.",
  `For GraphQL, use ${GRAPHQL_OPERATION_PROMPT_NAME} to discover the schema and registered operations before calling graphql_operation_run. Field scopes and mutation confirmation apply.`,
].join(" ");

export function createMcpServer() {
  const server = createMcpServerInstance();
  registerMcpServerCapabilities(server);
  return server;
}

/** Construct the protocol instance before attaching application capabilities. */
export function createMcpServerInstance() {
  return new McpServer(
    {
      name: "life-ustc-mcp",
      version: "1.0.0",
    },
    {
      instructions: SERVER_INSTRUCTIONS,
    },
  );
}

export function registerMcpServerCapabilities(server: McpServer) {
  installMcpToolDescriptorDefaults(server);

  registerBusTools(server);
  registerCommentTools(server);
  registerDescriptionTools(server);
  registerProfileTools(server);
  registerUploadTools(server);
  registerCourseTools(server);
  registerWorkspaceTools(server);
  registerSectionDataTools(server);
  registerWeatherTools(server);
  registerRoomMapTools(server);
  registerYoungEventTools(server);
  registerYoungWorkspaceTools(server);
  registerWorkspaceDataTools(server);
  registerCalendarTools(server);
  registerGraphqlOperationTool(server);
  registerGraphqlResources(server);
  registerGraphqlPrompts(server);
  assertRegisteredMcpToolMetadata(server);
}
