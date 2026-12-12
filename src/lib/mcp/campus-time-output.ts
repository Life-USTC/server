import { z } from "zod";
import {
  campusCalendarDateSchema,
  campusClockSchema,
  datedArrivalClockSchema,
  datedDepartureClockSchema,
  dateTimeSchema,
} from "@/lib/api/schemas/response-schema-primitives";
import { isRecord } from "@/lib/is-record";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";

export const CAMPUS_TIME_INSTRUCTIONS =
  "Life@USTC campus dates and clock times in Hefei use Asia/Shanghai (UTC+8). Convert Unix milliseconds to the requested display timezone.";

export function campusTimeHint(locale: unknown) {
  return locale === "en-us"
    ? "Hefei campus time uses Asia/Shanghai (UTC+8). Timestamps use Unix milliseconds."
    : "合肥校区使用北京时间（Asia/Shanghai，UTC+8）。时间戳单位为毫秒。";
}

type Schema = z.core.$ZodType;
type Mode = "default" | "full" | "advertised";
type Output = { schema: Schema; campusTime: boolean };

const calendarDate = z.iso
  .date()
  .describe("Campus calendar date (YYYY-MM-DD).");
const epochMilliseconds = z.number().int().describe("Unix milliseconds.");
const cache = {
  default: new WeakMap<Schema, Output>(),
  full: new WeakMap<Schema, Output>(),
  advertised: new WeakMap<Schema, Output>(),
};

function timeField(schema: Schema): Schema {
  return schema instanceof z.ZodOptional || schema instanceof z.ZodNullable
    ? timeField(schema.unwrap())
    : schema;
}

function withNullability(source: Schema, target: z.ZodType): z.ZodType {
  if (source instanceof z.ZodOptional) {
    return withNullability(source.unwrap(), target).optional();
  }
  if (source instanceof z.ZodNullable) {
    return withNullability(source.unwrap(), target).nullable();
  }
  return target;
}

function timestamp(value: unknown) {
  return typeof value === "string"
    ? Date.parse(value)
    : value instanceof Date
      ? value.getTime()
      : value;
}

function objectOutput(source: z.ZodObject, mode: Mode): Output {
  const shape: Record<string, Schema> = {};
  const fields: Array<(result: Record<string, unknown>) => void> = [];
  let campusTime = false;

  for (const [key, field] of Object.entries(source.shape)) {
    const kind = timeField(field);
    if (kind === campusCalendarDateSchema) {
      shape[key] = withNullability(field, calendarDate);
      campusTime = true;
      fields.push((result) => {
        const value = result[key];
        if (value instanceof Date || typeof value === "string") {
          result[key] = formatShanghaiDate(new Date(value));
        }
      });
    } else if (kind === dateTimeSchema) {
      const epoch = `${key}Ms`;
      shape[epoch] = withNullability(field, epochMilliseconds);
      if (mode === "full") shape[key] = field;
      if (mode === "advertised") shape[key] = z.optional(field);
      campusTime = true;
      fields.push((result) => {
        const value = result[key];
        if (value === undefined) return;
        if (!(epoch in result)) result[epoch] = timestamp(value);
        if (mode === "default") delete result[key];
        else if (value instanceof Date)
          result[key] = toShanghaiIsoString(value);
      });
    } else if (
      kind === datedDepartureClockSchema ||
      kind === datedArrivalClockSchema
    ) {
      shape[key] = mode === "full" ? field : z.optional(field);
      campusTime = true;
      if (mode === "default") {
        fields.push((result) => {
          delete result[key];
        });
      }
    } else {
      const nested = mcpTimeOutput(field, mode);
      shape[key] ??= nested.schema;
      campusTime ||= nested.campusTime || kind === campusClockSchema;
    }
  }

  const output = source.clone({ ...source.def, shape });
  return {
    campusTime,
    schema:
      fields.length === 0
        ? output
        : z.preprocess((value) => {
            if (!isRecord(value)) return value;
            const result = { ...value };
            for (const encode of fields) encode(result);
            return result;
          }, output),
  };
}

/** Compile the wire schema from the time types declared by the result DTOs. */
export function mcpTimeOutput(source: Schema, mode: Mode): Output {
  const cached = cache[mode].get(source);
  if (cached) return cached;
  let output: Output = {
    schema: source,
    campusTime: source instanceof z.ZodISODate,
  };
  if (source instanceof z.ZodObject) {
    output = objectOutput(source, mode);
  } else if (
    source instanceof z.ZodOptional ||
    source instanceof z.ZodNullable
  ) {
    const inner = mcpTimeOutput(source.unwrap(), mode);
    output = {
      campusTime: inner.campusTime,
      schema:
        source instanceof z.ZodOptional
          ? z.optional(inner.schema)
          : z.nullable(inner.schema),
    };
  } else if (source instanceof z.ZodArray) {
    const item = mcpTimeOutput(source.element, mode);
    output = {
      campusTime: item.campusTime,
      schema: source.clone({ ...source.def, element: item.schema }),
    };
  } else if (source instanceof z.ZodUnion) {
    const variants = source.options.map((option) =>
      mcpTimeOutput(option, mode),
    );
    output = {
      campusTime: variants.some((variant: Output) => variant.campusTime),
      // The configured DTO variants still validate their discriminators after preprocessing.
      schema: z.union(variants.map((variant: Output) => variant.schema)),
    };
  } else if (
    source instanceof z.ZodLazy &&
    source.unwrap() instanceof z.ZodObject
  ) {
    output = {
      // The recursive object DTOs are comment nodes with typed timestamps.
      campusTime: true,
      schema: z.lazy(() => mcpTimeOutput(source.unwrap(), mode).schema),
    };
  }
  cache[mode].set(source, output);
  return output;
}
