import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import { registerCourseSearchTools } from "@/lib/mcp/tools/catalog/course-search-tools";
import { registerCourseSectionMatchTools } from "@/lib/mcp/tools/catalog/course-section-match-tools";
import { registerCourseSemesterTools } from "@/lib/mcp/tools/catalog/course-semester-tools";
import { registerCourseTeacherTools } from "@/lib/mcp/tools/catalog/course-teacher-tools";
import { registerSectionHistoryTools } from "@/lib/mcp/tools/catalog/section-history-tools";

export function registerCourseTools(server: McpToolRegistrar) {
  registerSectionHistoryTools(server);
  registerCourseSemesterTools(server);
  registerCourseSearchTools(server);
  registerCourseTeacherTools(server);
  registerCourseSectionMatchTools(server);
}
