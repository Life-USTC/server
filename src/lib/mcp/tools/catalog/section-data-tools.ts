import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import { registerSectionRecordTools } from "@/lib/mcp/tools/catalog/section-records/record-tools";
import { registerSectionHomeworkTools } from "@/lib/mcp/tools/community/homework/homework-tools";

export function registerSectionDataTools(server: McpToolRegistrar) {
  registerSectionHomeworkTools(server);
  registerSectionRecordTools(server);
}
