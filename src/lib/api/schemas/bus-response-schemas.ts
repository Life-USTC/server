import * as z from "zod";
import { busCampusSchema } from "./misc-response-schema-core";
import {
  campusCalendarDateSchema,
  campusClockSchema,
  datedArrivalClockSchema,
  datedDepartureClockSchema,
  dateTimeSchema,
} from "./response-schema-primitives";

const busTripInfoSchema = z.strictObject({
  title: z.string(),
  sourceUrl: z.string(),
  extra: z.boolean(),
  added: z.boolean(),
  boarding: z.string().nullable(),
  via: z.string().nullable(),
});
const busServiceSchema = z.strictObject({
  date: z.iso.date(),
  dayType: z.enum(["weekday", "saturday", "sunday"]),
  status: z.enum(["scheduled", "suspended", "unpublished"]),
  season: z.enum(["term", "summer", "winter"]).nullable(),
  kind: z.enum(["regular", "holiday", "makeup"]).nullable(),
  sourceUrl: z.string().nullable(),
  tables: z.array(
    z.strictObject({
      title: z.string(),
      from: z.iso.date(),
      until: z.iso.date(),
      url: z.string(),
      extra: z.boolean(),
      boarding: z.string().nullable(),
      pattern: z.enum(["weekday", "saturday", "sunday", "off"]),
      routeIds: z.array(z.int()),
    }),
  ),
});

const busCampusSummarySchema = busCampusSchema.extend({
  namePrimary: z.string(),
  nameSecondary: z.string().nullable(),
});

const busTripStopTimeSummarySchema = z.strictObject({
  stopOrder: z.number().int(),
  campusId: z.number().int(),
  campusName: z.string(),
  time: campusClockSchema.nullable(),
  minutesSinceMidnight: z.number().int().nullable(),
  isPassThrough: z.boolean(),
  estimated: z.boolean().optional(),
});

const busRouteSummarySchema = z.strictObject({
  id: z.number().int(),
  nameCn: z.string(),
  nameEn: z.string().nullable(),
  descriptionPrimary: z.string(),
  descriptionSecondary: z.string().nullable(),
  stops: z.array(
    z.strictObject({
      stopOrder: z.number().int(),
      campus: busCampusSummarySchema,
    }),
  ),
});

const busRouteCoreSchema = busRouteSummarySchema.pick({
  id: true,
  nameCn: true,
  nameEn: true,
  descriptionPrimary: true,
  descriptionSecondary: true,
});

const busTripSummarySchema = z.strictObject({
  serviceInfo: busTripInfoSchema.optional(),
  id: z.number().int(),
  routeId: z.number().int(),
  dayType: z.enum(["weekday", "saturday", "sunday"]),
  position: z.number().int(),
  stopTimes: z.array(busTripStopTimeSummarySchema),
  departureTime: campusClockSchema.nullable(),
  departureMinutes: z.number().int().nullable(),
  arrivalTime: campusClockSchema.nullable(),
  arrivalMinutes: z.number().int().nullable(),
});

export const busQueryResponseSchema = z.strictObject({
  service: busServiceSchema.optional(),
  locale: z.enum(["zh-cn", "en-us"]),
  fetchedAt: dateTimeSchema,
  version: z
    .strictObject({
      id: z.number().int(),
      key: z.string(),
      title: z.string(),
      effectiveFrom: campusCalendarDateSchema.nullable(),
      effectiveUntil: campusCalendarDateSchema.nullable(),
      importedAt: dateTimeSchema,
      notice: z
        .strictObject({
          message: z.string().nullable(),
          url: z.string().nullable(),
        })
        .nullable(),
    })
    .nullable(),
  availableVersions: z.array(
    z.strictObject({
      id: z.number().int(),
      key: z.string(),
      title: z.string(),
      effectiveFrom: campusCalendarDateSchema.nullable(),
      effectiveUntil: campusCalendarDateSchema.nullable(),
      importedAt: dateTimeSchema,
      notice: z
        .strictObject({
          message: z.string().nullable(),
          url: z.string().nullable(),
        })
        .nullable(),
    }),
  ),
  campuses: z.array(busCampusSummarySchema),
  routes: z.array(busRouteSummarySchema),
  trips: z.array(busTripSummarySchema),
  preferences: z
    .strictObject({
      preferredOriginCampusId: z.number().int().nullable(),
      preferredDestinationCampusId: z.number().int().nullable(),
      showDepartedTrips: z.boolean(),
    })
    .nullable(),
  notice: z
    .strictObject({
      message: z.string().nullable(),
      url: z.string().nullable(),
    })
    .nullable(),
});

export const busPreferenceResponseSchema = z.strictObject({
  preference: z.strictObject({
    preferredOriginCampusId: z.number().int().nullable(),
    preferredDestinationCampusId: z.number().int().nullable(),
    showDepartedTrips: z.boolean(),
  }),
});

export const busRouteSearchResponseSchema = z.strictObject({
  service: busServiceSchema.optional(),
  originCampus: busCampusSummarySchema.nullable(),
  destinationCampus: busCampusSummarySchema.nullable(),
  total: z.number().int().nonnegative(),
  routes: z.array(
    busRouteCoreSchema.extend({
      originCampus: busCampusSummarySchema.nullable(),
      destinationCampus: busCampusSummarySchema.nullable(),
      stopCount: z.number().int().nonnegative(),
      weekdayTrips: z.number().int().nonnegative(),
      saturdayTrips: z.number().int().nonnegative(),
      sundayTrips: z.number().int().nonnegative(),
      stops: z.array(
        z.strictObject({
          stopOrder: z.number().int(),
          campus: busCampusSummarySchema,
        }),
      ),
    }),
  ),
});

const busNextDepartureSchema = z.strictObject({
  serviceInfo: busTripInfoSchema.optional(),
  tripId: z.number().int(),
  routeId: z.number().int(),
  route: busRouteCoreSchema,
  originCampus: busCampusSummarySchema.nullable(),
  destinationCampus: busCampusSummarySchema.nullable(),
  departureTime: datedDepartureClockSchema.nullable(),
  arrivalTime: datedArrivalClockSchema.nullable(),
  departureEstimated: z.boolean(),
  arrivalEstimated: z.boolean(),
  minutesUntilDeparture: z.number().int().nullable(),
  dayType: z.enum(["weekday", "saturday", "sunday"]),
  status: z.enum(["upcoming", "departed"]),
  serviceDate: z.iso.date().describe("Service date in Asia/Shanghai."),
  departureAtMs: z
    .number()
    .int()
    .nullable()
    .describe("Departure as Unix milliseconds."),
  arrivalAtMs: z
    .number()
    .int()
    .nullable()
    .describe("Arrival as Unix milliseconds."),
});

export const busNextDeparturesResponseSchema = z.strictObject({
  nextService: busServiceSchema.optional(),
  service: busServiceSchema.optional(),
  originCampus: busCampusSummarySchema.nullable(),
  destinationCampus: busCampusSummarySchema.nullable(),
  atTime: dateTimeSchema,
  timeZone: z.literal("Asia/Shanghai"),
  dayType: z.enum(["weekday", "saturday", "sunday"]),
  totalRoutes: z.number().int().nonnegative(),
  departures: z.array(busNextDepartureSchema),
  nextAvailableDeparture: busNextDepartureSchema.nullable(),
  nextDeparture: busNextDepartureSchema
    .nullable()
    .describe(
      "The first upcoming departure, including the next service date when today's departures have ended.",
    ),
  message: z.string().nullable(),
});
