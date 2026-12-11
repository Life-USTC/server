import { z } from "zod";
import { isRecord } from "@/lib/is-record";
import { APP_TIME_ZONE } from "@/lib/time/parse-date-input";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";

export const CAMPUS_TIME_INSTRUCTIONS =
  "Life@USTC campus dates and clock times in Hefei use Asia/Shanghai (UTC+8). Convert Unix milliseconds to the requested display timezone.";

function campusTimeHint(locale: unknown) {
  return locale === "en-us"
    ? "Hefei campus time uses Asia/Shanghai (UTC+8). Timestamps use Unix milliseconds."
    : "合肥校区使用北京时间（Asia/Shanghai，UTC+8）。时间戳单位为毫秒。";
}

const unixMilliseconds = z.number().int().describe("Unix milliseconds.");
const calendarDate = z.iso
  .date()
  .describe("Campus calendar date (YYYY-MM-DD).");

// The API serializes these calendar fields as datetimes. Preserve their
// calendar meaning at the MCP boundary, including in nested section records.
const calendarDateFields = new Set([
  "date",
  "examDate",
  "startDate",
  "endDate",
  "effectiveFrom",
  "effectiveUntil",
]);

const busClockTimeFields: Record<string, string> = {
  departureTime: "departureAtMs",
  arrivalTime: "arrivalAtMs",
};

const localClockFields = new Set([
  "startTime",
  "endTime",
  "departureTime",
  "arrivalTime",
  "time",
]);

type OutputSchema = z.core.$ZodType;
type TimeProjectionContext = {
  mode: "default" | "full";
  hasCampusTime: boolean;
};
type Projection = {
  schema: OutputSchema;
  apply: (value: unknown, context: TimeProjectionContext) => unknown;
};

const projections = new WeakMap<OutputSchema, Projection>();

function fieldFormat(schema: OutputSchema): string | null {
  if (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable) {
    return fieldFormat(schema.unwrap());
  }
  return schema instanceof z.ZodString || schema instanceof z.ZodISODate
    ? (schema.format ?? null)
    : schema instanceof z.ZodISODateTime
      ? "datetime"
      : null;
}

function preserveNullability(
  source: OutputSchema,
  target: z.ZodType,
): z.ZodType {
  if (source instanceof z.ZodOptional) {
    return preserveNullability(source.unwrap(), target).optional();
  }
  if (source instanceof z.ZodNullable) {
    return preserveNullability(source.unwrap(), target).nullable();
  }
  return target;
}

function projectObject(schema: z.ZodObject): Projection {
  const shape: Record<string, OutputSchema> = {};
  const fields = Object.entries(schema.shape).map(([key, source]) => {
    const format = fieldFormat(source);
    const dateOnly = format === "datetime" && calendarDateFields.has(key);
    const epochKey = format === "datetime" && !dateOnly ? `${key}Ms` : null;
    const busEpochKey = Object.hasOwn(busClockTimeFields, key)
      ? busClockTimeFields[key]
      : null;
    const isDatedBusTime =
      busEpochKey !== null && Object.hasOwn(schema.shape, busEpochKey);
    const nested = getProjection(source);
    if (dateOnly) {
      shape[key] = preserveNullability(source, calendarDate);
    } else if (epochKey) {
      shape[epochKey] = preserveNullability(source, unixMilliseconds);
      shape[key] = source.optional();
    } else {
      shape[key] ??= isDatedBusTime ? z.optional(nested.schema) : nested.schema;
    }

    return {
      key,
      dateOnly,
      epochKey,
      busEpochKey: isDatedBusTime ? busEpochKey : null,
      format,
      nested,
    };
  });

  return {
    schema: schema.clone({ ...schema.def, shape }),
    apply(value, context) {
      if (!isRecord(value)) return value;
      const output = { ...value };
      for (const {
        key,
        dateOnly,
        epochKey,
        busEpochKey,
        format,
        nested,
      } of fields) {
        if (!Object.hasOwn(value, key)) continue;
        const item = value[key];
        if (dateOnly) {
          context.hasCampusTime = true;
          output[key] =
            typeof item === "string"
              ? formatShanghaiDate(new Date(item))
              : item;
        } else if (epochKey) {
          context.hasCampusTime = true;
          if (!Object.hasOwn(value, epochKey)) {
            output[epochKey] =
              typeof item === "string" ? Date.parse(item) : item;
          }
          if (context.mode === "default") delete output[key];
        } else if (
          busEpochKey &&
          context.mode === "default" &&
          (typeof value[busEpochKey] === "number" || item === null)
        ) {
          context.hasCampusTime = true;
          delete output[key];
        } else {
          if (
            format === "date" ||
            (item !== null && localClockFields.has(key)) ||
            (key === "timeZone" && item === APP_TIME_ZONE)
          ) {
            context.hasCampusTime = true;
          }
          output[key] = nested.apply(item, context);
        }
      }
      return output;
    },
  };
}

function buildProjection(schema: OutputSchema): Projection {
  if (schema instanceof z.ZodObject) return projectObject(schema);

  if (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable) {
    const inner = getProjection(schema.unwrap());
    return {
      schema:
        schema instanceof z.ZodOptional
          ? z.optional(inner.schema)
          : z.nullable(inner.schema),
      apply: (value, context) =>
        value == null ? value : inner.apply(value, context),
    };
  }

  if (schema instanceof z.ZodArray) {
    const item = getProjection(schema.element);
    return {
      schema: schema.clone({ ...schema.def, element: item.schema }),
      apply: (value, context) =>
        Array.isArray(value)
          ? value.map((entry) => item.apply(entry, context))
          : value,
    };
  }

  if (schema instanceof z.ZodUnion) {
    const options = schema.options;
    const variants = options.map((option) => getProjection(option));
    return {
      schema: schema.clone({
        ...schema.def,
        options: variants.map((variant) => variant.schema),
      }),
      apply(value, context) {
        const index = options.findIndex(
          (option) => z.safeParse(option, value).success,
        );
        return variants[index]?.apply(value, context) ?? value;
      },
    };
  }

  if (schema instanceof z.ZodLazy) {
    const target = schema.unwrap();
    if (!(target instanceof z.ZodObject)) {
      // Leave opaque JSON (including GraphQL data and provider payloads) alone.
      return { schema, apply: (value) => value };
    }
    // Comment replies recursively refer to their parent node schema.
    let inner: Projection | undefined;
    const resolve = () => (inner ??= getProjection(target));
    return {
      schema: z.lazy(() => resolve().schema),
      apply: (value, context) => resolve().apply(value, context),
    };
  }

  return { schema, apply: (value) => value };
}

function getProjection(schema: OutputSchema): Projection {
  const projection = projections.get(schema) ?? buildProjection(schema);
  projections.set(schema, projection);
  return projection;
}

export function advertisedCampusTimeSchema(schema: z.ZodType) {
  const projected = getProjection(schema).schema;
  if (!(projected instanceof z.ZodObject)) {
    throw new TypeError("Expected an MCP tool output schema object");
  }
  return projected.extend({ timeHint: z.string().optional() });
}

export function projectCampusTimeResult(
  data: Record<string, unknown>,
  schema: z.ZodType,
  mode: "default" | "full",
  locale: unknown,
) {
  const context = { mode, hasCampusTime: false };
  const projected = getProjection(schema).apply(data, context);
  if (!isRecord(projected))
    throw new TypeError("Expected an MCP tool result object");
  return context.hasCampusTime && projected.success === true
    ? { ...projected, timeHint: campusTimeHint(locale) }
    : projected;
}
