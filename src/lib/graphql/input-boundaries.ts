import { GraphQLError } from "graphql";
import * as z from "zod";
import { BUS_VERSION_KEY_PATTERN } from "@/features/bus/lib/bus-version-key";
import { catalogAdvancedSchemas } from "@/features/catalog/lib/catalog-advanced-filters";
import { catalogSearchSchema } from "@/features/catalog/lib/catalog-search-schema";
import { roomCodeSchema } from "@/features/rooms/server/room-map-schema";
import {
  WEATHER_LOCATIONS,
  type WeatherLocationKey,
} from "@/features/weather/server/weather-types";
import { youngEventsQuerySchema } from "@/lib/api/schemas/young-event-schemas";
import { parseDateInput } from "@/lib/time/parse-date-input";
import { GRAPHQL_LIMITS } from "./constants";

function badUserInput(message: string): never {
  throw new GraphQLError(message, {
    extensions: { code: "BAD_USER_INPUT" },
  });
}

export function requireGraphqlId(value: number, name: string) {
  if (!Number.isInteger(value) || value < 1) {
    badUserInput(`${name} must be a positive integer.`);
  }
  return value;
}

export function validateOptionalGraphqlId(
  value: number | null | undefined,
  name: string,
) {
  return value == null ? undefined : requireGraphqlId(value, name);
}

export function validateGraphqlIdList(
  values: number[] | null | undefined,
  name: string,
) {
  if (values == null) return undefined;
  if (values.length > GRAPHQL_LIMITS.idList) {
    badUserInput(
      `${name} must contain at most ${GRAPHQL_LIMITS.idList} items.`,
    );
  }
  if (values.some((value) => !Number.isInteger(value) || value < 1)) {
    badUserInput(`${name} must contain positive integers.`);
  }
  return values;
}

function validateOptionalText(
  value: string | null | undefined,
  name: string,
  maxLength: number,
) {
  if (value == null) return undefined;
  if (value.length > maxLength) {
    badUserInput(`${name} must not exceed ${maxLength} characters.`);
  }
  return value;
}

export function validateGraphqlSearch(value: string | null | undefined) {
  if (value == null) return undefined;
  const parsed = catalogSearchSchema.safeParse(value);
  if (!parsed.success) badUserInput(parsed.error.issues[0].message);
  return parsed.data;
}

/** Young taxonomy values and searches accept one character, unlike catalog search. */
export function validateGraphqlYoungText(
  value: string | null | undefined,
  field: "category" | "module" | "activityLevel" | "search" | "organizationId",
) {
  if (value == null) return undefined;
  const parsed = youngEventsQuerySchema.shape[field].safeParse(value);
  if (!parsed.success)
    badUserInput(`${field}: ${parsed.error.issues[0].message}`);
  return parsed.data;
}

export function validateGraphqlTeacherCode(value: string | null | undefined) {
  return validateOptionalText(
    value,
    "teacherCode",
    GRAPHQL_LIMITS.teacherCodeChars,
  );
}

export function validateGraphqlWeekday(value: number | null | undefined) {
  if (value == null) return undefined;
  if (!Number.isInteger(value) || value < 1 || value > 7) {
    badUserInput("weekday must be between 1 and 7.");
  }
  return value;
}

export function validateGraphqlServiceDate(value: string | null | undefined) {
  if (value == null) return undefined;
  if (!z.iso.date().safeParse(value).success)
    badUserInput("serviceDate must be a Shanghai calendar date (YYYY-MM-DD).");
  return value;
}

export function validateGraphqlVersionKey(value: string | null | undefined) {
  value = value?.trim();
  const versionKey = validateOptionalText(
    value,
    "versionKey",
    GRAPHQL_LIMITS.versionKeyChars,
  );
  if (versionKey !== undefined && !BUS_VERSION_KEY_PATTERN.test(versionKey)) {
    badUserInput("versionKey has an invalid format.");
  }
  return versionKey;
}

export function requireGraphqlYoungEventId(value: string): string {
  const youngId = validateOptionalText(
    value.trim(),
    "youngId",
    GRAPHQL_LIMITS.versionKeyChars,
  );
  if (!youngId) {
    badUserInput("youngId must be a non-empty string.");
  }
  return youngId;
}

export function requireGraphqlYoungOrganizerId(value: string): string {
  const organizerId = validateOptionalText(
    value.trim(),
    "organizerId",
    GRAPHQL_LIMITS.versionKeyChars,
  );
  if (!organizerId) {
    badUserInput("organizerId must be a non-empty string.");
  }
  return organizerId;
}

export function validateGraphqlYoungDate(
  value: string | null | undefined,
  name: "dateFrom" | "dateTo",
) {
  if (value == null) return undefined;
  const date = value.trim();
  if (!date || !(parseDateInput(date) instanceof Date)) {
    badUserInput(`${name} must be a valid Shanghai date or date-time.`);
  }
  return date;
}

const WEATHER_LOCATION_KEYS = new Set(
  WEATHER_LOCATIONS.map((location) => location.key),
);

export function validateGraphqlWeatherLocationKey(
  value: string,
): WeatherLocationKey {
  const locationKey = validateOptionalText(
    value,
    "locationKey",
    GRAPHQL_LIMITS.versionKeyChars,
  ) as WeatherLocationKey | undefined;
  if (!locationKey || !WEATHER_LOCATION_KEYS.has(locationKey)) {
    badUserInput(
      `locationKey must be one of: ${[...WEATHER_LOCATION_KEYS].join(", ")}.`,
    );
  }
  return locationKey;
}

export function validateGraphqlRoomCode(value: string) {
  const parsed = roomCodeSchema.safeParse(value);
  if (!parsed.success) badUserInput("Invalid room code.");
  return parsed.data;
}

export function validateGraphqlAdvancedFilters<
  K extends keyof typeof catalogAdvancedSchemas,
>(kind: K, value: object | null | undefined) {
  const result = catalogAdvancedSchemas[kind].safeParse(
    Object.fromEntries(
      Object.entries(value ?? {}).filter(([, value]) => value != null),
    ),
  );
  if (!result.success)
    badUserInput(
      result.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; "),
    );
  return result.data;
}
