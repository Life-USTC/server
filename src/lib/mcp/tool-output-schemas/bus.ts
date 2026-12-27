import { z } from "zod";
import {
  busNextDeparturesResponseSchema,
  busPreferenceResponseSchema,
  busQueryResponseSchema,
  busRouteCoreSchema,
} from "@/lib/api/schemas/bus-response-schemas";
import { dateTimeSchema } from "@/lib/api/schemas/response-schema-primitives";
import { type McpToolOutputSchema, objectOutputSchema } from "./builders";
import { compactCampusSchema } from "./catalog-context-schemas";

const compactBusCampusSchema =
  busQueryResponseSchema.shape.campuses.element.pick({
    id: true,
    namePrimary: true,
    nameSecondary: true,
  });

const busStopSchema = z.union([
  z.strictObject({ stopOrder: z.number().int(), campus: compactCampusSchema }),
  z.strictObject({
    stopOrder: z.number().int(),
    campusId: z.number().int(),
    campusName: z.string(),
  }),
]);
const busStopTimeSchema =
  busQueryResponseSchema.shape.trips.element.shape.stopTimes.element;
const busTripSlotSchema = z.strictObject({
  serviceInfo: busQueryResponseSchema.shape.trips.element.shape.serviceInfo,
  position: z.number().int(),
  stopTimes: z.array(
    busStopTimeSchema.pick({ stopOrder: true, time: true, estimated: true }),
  ),
});

export const compactBusRouteSchema = z
  .strictObject({
    ...busQueryResponseSchema.shape.routes.element.shape,
    routeId: z.number().int(),
    weekdayTrips: z.number().int().nonnegative(),
    saturdayTrips: z.number().int().nonnegative(),
    sundayTrips: z.number().int().nonnegative(),
    stopCount: z.number().int().nonnegative(),
    stops: z.array(busStopSchema),
    originCampus: compactCampusSchema.nullable(),
    destinationCampus: compactCampusSchema.nullable(),
  })
  .partial();

export const compactBusTripSchema = z
  .strictObject({
    ...busQueryResponseSchema.shape.trips.element.shape,
    ...busNextDeparturesResponseSchema.shape.departures.element.shape,
    route: compactBusRouteSchema,
    originCampus: compactCampusSchema.nullable(),
    destinationCampus: compactCampusSchema.nullable(),
  })
  .partial();

const datedBusDepartureSchema = compactBusTripSchema.required({
  serviceDate: true,
  departureAtMs: true,
  arrivalAtMs: true,
});

const busVersionSummarySchema = busQueryResponseSchema.shape.version
  .unwrap()
  .pick({
    key: true,
    title: true,
    effectiveFrom: true,
    effectiveUntil: true,
  });

export const busCountsSchema = z.strictObject({
  campuses: z.number().int().nonnegative(),
  routes: z.number().int().nonnegative(),
  weekdayTrips: z.number().int().nonnegative(),
  saturdayTrips: z.number().int().nonnegative(),
  sundayTrips: z.number().int().nonnegative(),
});

const busTimetableUnavailable = z.strictObject({
  success: z.literal(true),
  locale: busQueryResponseSchema.shape.locale,
  hasData: z.literal(false),
  message: z.string(),
});

const busTimetableNoticeSchema = z
  .strictObject({ message: z.string() })
  .nullable();

export const busTimetableDefaultSchema = z.union([
  z.strictObject({
    success: z.literal(true),
    locale: busQueryResponseSchema.shape.locale,
    fetchedAt: dateTimeSchema,
    service: busQueryResponseSchema.shape.service,
    version: busVersionSummarySchema.nullable(),
    counts: busCountsSchema,
    campuses: z.array(compactBusCampusSchema),
    routes: z.array(busRouteCoreSchema),
    preferences: busQueryResponseSchema.shape.preferences,
    nextDepartures: busNextDeparturesResponseSchema.shape.departures,
    nextDeparturesMessage: z.string().nullable(),
    notice: busTimetableNoticeSchema,
  }),
  busTimetableUnavailable,
]);

export const busTimetableFullSchema = z.union([
  z.strictObject({
    ...busQueryResponseSchema.shape,
    success: z.literal(true),
    counts: busCountsSchema,
    nextDepartures: busNextDeparturesResponseSchema.shape.departures,
    nextDeparturesMessage: z.string().nullable(),
  }),
  busTimetableUnavailable,
]);

export const busModeOutputSchemas = {
  catalog_bus_timetable_get: {
    default: busTimetableDefaultSchema,
    full: busTimetableFullSchema,
  },
} satisfies Record<string, Record<"default" | "full", McpToolOutputSchema>>;

export const busToolOutputSchemas: Record<string, McpToolOutputSchema> = {
  catalog_bus_timetable_get: objectOutputSchema({
    service: busQueryResponseSchema.shape.service,
    locale: busQueryResponseSchema.shape.locale,
    fetchedAt: dateTimeSchema,
    version: z
      .union([busVersionSummarySchema, busQueryResponseSchema.shape.version])
      .nullable(),
    counts: busCountsSchema,
    campuses: z.array(
      z.union([
        compactBusCampusSchema,
        busQueryResponseSchema.shape.campuses.element,
      ]),
    ),
    routes: z.array(
      z.union([
        busRouteCoreSchema,
        busQueryResponseSchema.shape.routes.element,
      ]),
    ),
    trips: z.array(compactBusTripSchema),
    availableVersions: busQueryResponseSchema.shape.availableVersions,
    preferences: busQueryResponseSchema.shape.preferences,
    nextDepartures: busNextDeparturesResponseSchema.shape.departures,
    nextDeparturesMessage: z.string().nullable(),
    notice: z.union([
      busTimetableNoticeSchema,
      busQueryResponseSchema.shape.notice,
    ]),
    hasData: z.boolean(),
  }),
  catalog_bus_route_list: objectOutputSchema({
    service: busQueryResponseSchema.shape.service,
    locale: z.string(),
    version: busQueryResponseSchema.shape.version,
    campuses: z.array(compactCampusSchema),
    routes: z.array(compactBusRouteSchema),
    notice: busQueryResponseSchema.shape.notice,
  }),
  catalog_bus_route_get: objectOutputSchema({
    service: busQueryResponseSchema.shape.service,
    routeId: z.number().int(),
    route: compactBusRouteSchema,
    weekday: z.array(busTripSlotSchema),
    saturday: z.array(busTripSlotSchema),
    sunday: z.array(busTripSlotSchema),
    alternateRoutes: z.array(compactBusRouteSchema),
    hasData: z.boolean(),
  }),
  workspace_bus_preferences_get: objectOutputSchema({
    preference: busPreferenceResponseSchema.shape.preference.nullable(),
  }),
  workspace_bus_preferences_set: objectOutputSchema(
    busPreferenceResponseSchema.shape,
  ),
  catalog_bus_route_search: objectOutputSchema({
    service: busQueryResponseSchema.shape.service,
    originCampus: compactCampusSchema.nullable(),
    destinationCampus: compactCampusSchema.nullable(),
    total: z.number().int().nonnegative(),
    routes: z.array(compactBusRouteSchema),
    hasData: z.boolean(),
  }),
  catalog_bus_departure_next: objectOutputSchema({
    nextService: busQueryResponseSchema.shape.service,
    service: busQueryResponseSchema.shape.service,
    atTime: dateTimeSchema,
    timeZone: z.literal("Asia/Shanghai"),
    dayType: z.enum(["weekday", "saturday", "sunday"]),
    totalRoutes: z.number().int().nonnegative(),
    departures: z.array(datedBusDepartureSchema),
    nextAvailableDeparture: datedBusDepartureSchema.nullable(),
    originCampus: compactCampusSchema.nullable(),
    destinationCampus: compactCampusSchema.nullable(),
    hasData: z.boolean(),
    message: z.string().nullable(),
  }),
};
