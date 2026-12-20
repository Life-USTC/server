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
import { CAMPUS_TIME_INSTRUCTIONS } from "./campus-time-output";
import {
  assertRegisteredMcpToolMetadata,
  installMcpToolDescriptorDefaults,
} from "./tool-descriptors";
import { registerYoungWorkspaceTools } from "./tools/workspace/young-workspace-tools";

const SERVER_INSTRUCTIONS = [
  "Use workspace_overview_get for counts and workspace_snapshot_get for a broad view. For the next class or bus, use workspace_schedule_next or catalog_bus_departure_next.",
  "For a class trip, match stop names with catalog_bus_route_list. Academic campus IDs and shuttle stop IDs are separate.",
  "Start with default mode and a small limit. Follow pagination and result hints, use stable IDs for details, and pass semesterId to find past-term subscriptions.",
  "Default mode uses compact data and Unix milliseconds. Full mode adds permitted details and readable times.",
  CAMPUS_TIME_INSTRUCTIONS,
  "Locale defaults to zh-cn (Chinese). Use en-us for English. Personal calendar links stay in Life@USTC.",
  "Confirm mutations with the user. Before workspace_subscription_import, preview codes with catalog_section_match_preview and reuse its semesterId.",
  `For GraphQL, use the ${GRAPHQL_OPERATION_PROMPT_NAME} prompt before graphql_operation_run.`,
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
