import { isRecord } from "@/lib/is-record";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";

export function toShanghaiIsoString(
  date: Date | string | null | undefined,
): string {
  if (!date) return "";
  return formatShanghaiTimestamp(date);
}

export function serializeDatesDeep(value: unknown): unknown {
  if (value instanceof Date) {
    return toShanghaiIsoString(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => serializeDatesDeep(item));
  }
  if (!isRecord(value)) return value;

  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    out[key] = serializeDatesDeep(value[key]);
  }
  return out;
}
