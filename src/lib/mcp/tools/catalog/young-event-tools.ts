import * as z from "zod";
import {
  getYoungEvent,
  getYoungEventWithSource,
  getYoungOrganizer,
  listYoungEvents,
  listYoungOrganizers,
} from "@/features/young/server/young-event-service";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  flexDateInputSchema,
  jsonToolResult,
  type McpModeInput,
  mcpModeInputSchema,
  parseMcpDateRange,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";

async function listYoungEventsTool({
  active,
  category,
  module,
  activityLevel,
  search,
  organizerId,
  organizationId,
  dateFrom,
  dateTo,
  timeBasis,
  dateUnknown,
  page,
  limit,
  mode,
}: {
  active?: boolean;
  dateUnknown?: boolean;
  category?: string;
  module?: string;
  activityLevel?: string;
  search?: string;
  organizerId?: string;
  organizationId?: string;
  dateFrom?: string;
  dateTo?: string;
  timeBasis?: "activity" | "registration";
  page: number;
  limit: number;
  mode?: McpModeInput;
}) {
  const dateRange = parseMcpDateRange({ dateFrom, dateTo });
  if (!dateRange.ok) return dateRange.result;

  try {
    const result = await listYoungEvents({
      active,
      category,
      module,
      activityLevel,
      search,
      organizerId,
      organizationId,
      dateFrom,
      dateTo,
      timeBasis,
      dateUnknown,
      page,
      pageSize: limit,
    });
    return jsonToolResult(result, { mode: resolveMcpMode(mode) });
  } catch (error) {
    if (error instanceof RangeError) {
      return jsonToolResult({
        success: false,
        error: "invalid_range",
        message: error.message,
      });
    }
    throw error;
  }
}

async function getYoungEventTool({
  youngId,
  mode,
}: {
  youngId: string;
  mode?: McpModeInput;
}) {
  const resolvedMode = resolveMcpMode(mode);
  const event =
    resolvedMode === "full"
      ? await getYoungEventWithSource(youngId, "mcp")
      : await getYoungEvent(youngId, "page");

  if (event == null) {
    return jsonToolResult(
      {
        success: false,
        found: false,
        error: "not_found",
        message: "Young event not found",
        youngId,
        event: null,
      },
      { mode: resolvedMode },
    );
  }

  return jsonToolResult(
    { found: true, youngId, event },
    { mode: resolvedMode },
  );
}

async function listYoungOrganizersTool({
  search,
  scope,
  page,
  limit,
  mode,
}: {
  search?: string;
  scope?: "school";
  page: number;
  limit: number;
  mode?: McpModeInput;
}) {
  const result = await listYoungOrganizers({
    search,
    scope,
    page,
    pageSize: limit,
  });
  return jsonToolResult(result, { mode: resolveMcpMode(mode) });
}

async function getYoungOrganizerTool({
  organizerId,
  mode,
}: {
  organizerId: string;
  mode?: McpModeInput;
}) {
  const resolvedMode = resolveMcpMode(mode);
  const organizer = await getYoungOrganizer(organizerId);
  return jsonToolResult(
    {
      success: organizer != null,
      ...(organizer
        ? {}
        : { error: "not_found", message: "Organizer not found" }),
      found: organizer != null,
      organizerId,
      organizer,
    },
    { mode: resolvedMode },
  );
}

export function registerYoungEventTools(server: McpToolRegistrar) {
  server.registerTool(
    "catalog_young_event_list",
    {
      description:
        "List second-classroom (第二课堂) signup events from young.ustc.edu.cn: name, category, module, activity level, participation form, signup window, event time, capacity, applied count, and status. Filter by module (德育/智育/体育/美育/劳育) or activity level (院级/校级/…). Sign-up itself happens on young.ustc.edu.cn.",
      inputSchema: {
        active: z
          .boolean()
          .optional()
          .describe(
            "Filter by source-active list membership, independently of the current signup window.",
          ),
        category: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .optional()
          .describe("Exact category filter, e.g. 单次项目 or 系列项目."),
        module: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .optional()
          .describe(
            "Second-classroom module code (d/z/t/m/l), short label (德/智/体/美/劳), or full label (德育/智育/体育/美育/劳育).",
          ),
        activityLevel: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .optional()
          .describe("Exact activity-level filter, e.g. 院级 or 校级."),
        search: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .optional()
          .describe(
            "Search public event names, locations and organizing units. Separate terms with spaces to require all of them. Campus abbreviations and synonyms are included.",
          ),
        organizerId: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .optional()
          .describe("Legacy local organizer ID or a school: identifier."),
        organizationId: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .optional()
          .describe(
            "School organization source ID across organizing, sponsoring, and delivery roles.",
          ),
        dateFrom: flexDateInputSchema
          .max(50)
          .optional()
          .describe("Inclusive Shanghai date/time range start."),
        dateTo: flexDateInputSchema
          .max(50)
          .optional()
          .describe("Inclusive Shanghai date/time range end."),
        dateUnknown: z
          .boolean()
          .optional()
          .describe(
            "Filter activities with no known start; incompatible with date bounds.",
          ),
        timeBasis: z
          .enum(["activity", "registration"])
          .optional()
          .describe("Date fields to use for range overlap filtering."),
        page: z.number().int().min(1).max(1000).default(1),
        limit: z.number().int().min(1).max(100).default(20),
        mode: mcpModeInputSchema,
      },
    },
    listYoungEventsTool,
  );

  server.registerTool(
    "catalog_young_event_get",
    {
      description:
        "Fetch a second-classroom (第二课堂) activity by its school event ID. Default mode returns the structured detail, including the organizing unit, sponsors, organizers, and linked series or sessions. Full mode also includes the deprecated raw upstream payload.",
      inputSchema: {
        youngId: z.string().trim().min(1),
        mode: mcpModeInputSchema,
      },
    },
    getYoungEventTool,
  );

  server.registerTool(
    "catalog_young_organizer_list",
    {
      description:
        "List second-classroom organizers and activity counts. Use scope=school to list school organizations across all roles.",
      inputSchema: {
        search: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .optional()
          .describe("Case-insensitive substring match on organizer name."),
        scope: z.literal("school").optional(),
        page: z.number().int().min(1).max(1000).default(1),
        limit: z.number().int().min(1).max(100).default(20),
        mode: mcpModeInputSchema,
      },
    },
    listYoungOrganizersTool,
  );

  server.registerTool(
    "catalog_young_organizer_get",
    {
      description:
        "Fetch a second-classroom organization by school source ID, school: identifier, or legacy local ID. Includes activity counts. To list its activities, pass the returned ID to catalog_young_event_list as organizerId.",
      inputSchema: {
        organizerId: z.string().trim().min(1).max(100),
        mode: mcpModeInputSchema,
      },
    },
    getYoungOrganizerTool,
  );
}
