import {
  getBusRouteTimetable,
  listBusRoutes,
  searchBusRoutes,
} from "@/features/bus/server/bus-service";
import {
  jsonToolResult,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import { shuttleStopHint } from "./bus-timetable-summary";
import type { BusLocale, McpModeInput } from "./bus-tool-types";

export async function listBusRoutesTool({ locale }: { locale: BusLocale }) {
  const result = await listBusRoutes(locale);
  return jsonToolResult(result, { mode: "default" });
}

export async function getBusRouteTimetableTool({
  routeId,
  versionKey,
  locale,
  mode,
}: {
  routeId: number;
  versionKey?: string;
  locale: BusLocale;
  mode?: McpModeInput;
}) {
  const result = await getBusRouteTimetable({
    routeId,
    locale,
    versionKey,
  });

  if (!result) {
    return jsonToolResult({
      success: false,
      error: "not_found",
      routeId,
      hasData: false,
      message: `No timetable found for route ${routeId}. Use catalog_bus_route_list to see available route IDs.`,
    });
  }

  return jsonToolResult(result, { mode: resolveMcpMode(mode) });
}

export async function searchBusRoutesTool({
  originCampusId,
  destinationCampusId,
  versionKey,
  locale,
  mode,
}: {
  originCampusId?: number;
  destinationCampusId?: number;
  versionKey?: string;
  locale: BusLocale;
  mode?: McpModeInput;
}) {
  const result = await searchBusRoutes({
    locale,
    originCampusId,
    destinationCampusId,
    versionKey,
  });

  const options = { mode: resolveMcpMode(mode) };
  if (!result)
    return jsonToolResult(
      { hasData: false, message: "No bus schedule data available" },
      options,
    );
  if (
    (originCampusId !== undefined && !result.originCampus) ||
    (destinationCampusId !== undefined && !result.destinationCampus)
  ) {
    return jsonToolResult(
      { ...result, hint: shuttleStopHint(locale, versionKey) },
      options,
    );
  }
  return jsonToolResult(result, options);
}
