import * as z from "zod";
import { busVersionKeySchema } from "@/features/bus/lib/bus-version-key";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  anchorTimeInputSchema,
  mcpLocaleInputSchema,
  mcpModeInputSchema,
} from "@/lib/mcp/tools/_shared/helpers";
import { getNextBusesTool } from "./bus-next-tool-handler";
import {
  getMyBusPreferencesTool,
  saveMyBusPreferencesTool,
} from "./bus-preference-tool-handlers";
import {
  getBusRouteTimetableTool,
  listBusRoutesTool,
  searchBusRoutesTool,
} from "./bus-route-tool-handlers";
import { queryBusTimetableTool } from "./bus-timetable-tool-handler";

const serviceDate = z.iso
  .date()
  .optional()
  .describe(
    "Shanghai date YYYY-MM-DD. Include for actual service and exceptions. Omit for recurring patterns.",
  );
const busDayTypeSchema = z
  .enum(["auto", "weekday", "saturday", "sunday"])
  .default("auto");
const stopIdHelp =
  "Shuttle stop ID from catalog_bus_route_list. Match stops by name. Academic campus IDs are separate.";
const stopId = z.number().int().positive();
const shuttleStopId = stopId.describe(stopIdHelp);
const busPreferenceCampusIdSchema = stopId
  .nullable()
  .default(null)
  .describe(stopIdHelp);

export function registerBusTools(server: McpToolRegistrar) {
  server.registerTool(
    "catalog_bus_timetable_get",
    {
      description:
        "Full USTC shuttle bus dataset for clients that need local filtering. Prefer catalog_bus_departure_next for departures or catalog_bus_route_list for discovery.",
      inputSchema: {
        serviceDate,
        versionKey: busVersionKeySchema.optional(),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    queryBusTimetableTool,
  );

  server.registerTool(
    "catalog_bus_route_list",
    {
      description:
        "List current shuttle stops and routes. Use campuses[].id for departure, route search and preference tools. Use route IDs with catalog_bus_route_get.",
      inputSchema: {
        serviceDate,
        locale: mcpLocaleInputSchema,
      },
    },
    listBusRoutesTool,
  );

  server.registerTool(
    "catalog_bus_route_get",
    {
      description:
        "Full weekday/Saturday/Sunday timetable for one route ID. Use catalog_bus_route_list first to find route IDs.",
      inputSchema: {
        serviceDate,
        routeId: z.number().int().positive(),
        versionKey: busVersionKeySchema.optional(),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    getBusRouteTimetableTool,
  );

  server.registerTool(
    "workspace_bus_preferences_get",
    {
      description:
        "Read the authenticated user's saved shuttle bus preferences.",
      inputSchema: {
        mode: mcpModeInputSchema,
      },
    },
    getMyBusPreferencesTool,
  );

  server.registerTool(
    "workspace_bus_preferences_set",
    {
      description:
        "Save the authenticated user's preferred shuttle bus campuses and show-departed setting.",
      inputSchema: {
        preferredOriginCampusId: busPreferenceCampusIdSchema,
        preferredDestinationCampusId: busPreferenceCampusIdSchema,
        showDepartedTrips: z.boolean(),
        mode: mcpModeInputSchema,
      },
    },
    saveMyBusPreferencesTool,
  );

  server.registerTool(
    "catalog_bus_route_search",
    {
      description:
        "Find shuttle routes by optional origin and destination stop IDs. Use catalog_bus_departure_next when the user asks when to leave.",
      inputSchema: {
        serviceDate,
        originCampusId: shuttleStopId.optional(),
        destinationCampusId: shuttleStopId.optional(),
        versionKey: busVersionKeySchema.optional(),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    searchBusRoutesTool,
  );

  server.registerTool(
    "catalog_bus_departure_next",
    {
      description:
        "Next shuttle departures between stops. For class travel, compare the absolute arrivalAtMs plus the stated walking time with class start. Flag estimates. A missing arrival time cannot confirm a connection.",
      inputSchema: {
        originCampusId: shuttleStopId,
        destinationCampusId: shuttleStopId,
        atTime: anchorTimeInputSchema
          .optional()
          .describe(
            "Anchor the departure query to this moment instead of the server clock. Accepts Unix milliseconds, YYYY-MM-DD, or ISO 8601 with offset.",
          ),
        dayType: busDayTypeSchema,
        includeDeparted: z.boolean().default(false),
        limit: z.number().int().min(1).max(50).default(5),
        versionKey: busVersionKeySchema.optional(),
        locale: mcpLocaleInputSchema,
        mode: mcpModeInputSchema,
      },
    },
    getNextBusesTool,
  );
}
