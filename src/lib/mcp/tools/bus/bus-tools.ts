import * as z from "zod";
import { busVersionKeySchema } from "@/features/bus/lib/bus-version-key";
import {
  getBusPreference,
  getBusRouteTimetable,
  getBusTimetableData,
  getNextBusDepartures,
  listBusRoutes,
  saveBusPreference,
  searchBusRoutes,
} from "@/features/bus/server/bus-service";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  anchorTimeInputSchema,
  jsonToolResult,
  mcpLocaleInputSchema,
  mcpModeInputSchema,
  parseOptionalMcpDate,
} from "../_shared/helpers";
import { ownedJsonTools } from "../_shared/owned-tools";
import { formatNextBusDepartures } from "./bus-departure-summary";
import {
  buildFullBusTimetable,
  shuttleStopHint,
  summarizeBusTimetable,
} from "./bus-timetable-summary";

const noBusData = {
  hasData: false,
  message: "No bus schedule data available",
} as const;
const versionedView = {
  versionKey: busVersionKeySchema.optional(),
  locale: mcpLocaleInputSchema,
  mode: mcpModeInputSchema,
};

function preferencePayload({
  preferredOriginCampusId,
  preferredDestinationCampusId,
  showDepartedTrips,
}: NonNullable<Awaited<ReturnType<typeof getBusPreference>>>) {
  return {
    preferredOriginCampusId,
    preferredDestinationCampusId,
    showDepartedTrips,
  };
}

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
        ...versionedView,
      },
    },
    async ({ mode, ...query }) => {
      const data = await getBusTimetableData(query);
      if (!data)
        return jsonToolResult({ locale: query.locale, ...noBusData }, { mode });
      return jsonToolResult(
        mode === "full"
          ? buildFullBusTimetable(data)
          : summarizeBusTimetable(data),
        { mode },
      );
    },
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
    async ({ locale, serviceDate }) =>
      jsonToolResult(await listBusRoutes(locale, serviceDate)),
  );

  server.registerTool(
    "catalog_bus_route_get",
    {
      description:
        "Full weekday/Saturday/Sunday timetable for one route ID. Use catalog_bus_route_list first to find route IDs.",
      inputSchema: {
        serviceDate,
        routeId: z.number().int().positive(),
        ...versionedView,
      },
    },
    async ({ mode, ...query }) => {
      const result = await getBusRouteTimetable(query);
      return jsonToolResult(
        result ?? {
          success: false,
          error: "not_found",
          routeId: query.routeId,
          hasData: false,
          message: `No timetable found for route ${query.routeId}. Use catalog_bus_route_list to see available route IDs.`,
        },
        { mode },
      );
    },
  );

  const owned = ownedJsonTools(server);
  owned(
    "workspace_bus_preferences_get",
    "Read the authenticated user's saved shuttle bus preferences.",
    { mode: mcpModeInputSchema },
    async (userId) => {
      const preference = await getBusPreference(userId);
      return { preference: preference ? preferencePayload(preference) : null };
    },
  );
  owned(
    "workspace_bus_preferences_set",
    "Save the authenticated user's preferred shuttle bus campuses and show-departed setting.",
    {
      preferredOriginCampusId: busPreferenceCampusIdSchema,
      preferredDestinationCampusId: busPreferenceCampusIdSchema,
      showDepartedTrips: z.boolean(),
      mode: mcpModeInputSchema,
    },
    async (userId, preferences) => {
      const result = await saveBusPreference(userId, preferences);
      return result.ok
        ? { preference: preferencePayload(result.preference) }
        : {
            success: false,
            error: "invalid_bus_preference",
            message: result.error,
            hint: "Use catalog_bus_route_list to find valid campus IDs before saving preferences.",
          };
    },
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
        ...versionedView,
      },
    },
    async ({ mode, ...query }) => {
      const result = await searchBusRoutes(query);
      if (!result) return jsonToolResult(noBusData, { mode });
      const missingStop =
        (query.originCampusId !== undefined && !result.originCampus) ||
        (query.destinationCampusId !== undefined && !result.destinationCampus);
      return jsonToolResult(
        missingStop
          ? { ...result, hint: shuttleStopHint(query.locale, query.versionKey) }
          : result,
        { mode },
      );
    },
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
        ...versionedView,
      },
    },
    async ({ mode, atTime, ...query }) => {
      const anchor = parseOptionalMcpDate("atTime", atTime, {
        dateOnlyAsShanghaiStart: true,
      });
      if (!anchor.ok) return anchor.result;
      const result = await getNextBusDepartures({
        ...query,
        atTime: anchor.value?.toISOString(),
      });
      return jsonToolResult(
        result
          ? formatNextBusDepartures(
              result,
              query.locale,
              mode,
              query.versionKey,
            )
          : noBusData,
        { mode },
      );
    },
  );
}
