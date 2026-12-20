import * as z from "zod";
import type { BusStaticPayload } from "../lib/bus-types";
import { busVersionKeySchema } from "../lib/bus-version-key";

const key = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(80);
const source = z
  .string()
  .regex(
    /^https:\/\/(?:www\.ustc\.edu\.cn\/info\/\d+\/\d+\.htm|www\.teach\.ustc\.edu\.cn\/calendar\/\d+\.html|life-ustc\.tiankaima\.dev\/news\/[a-z0-9]+)$/,
  );
const text = z.string().trim().min(1).max(350);
const label = z.strictObject({ "zh-cn": text, "en-us": text });
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const id = z.int().positive();
const campus = z.strictObject({
  id,
  name: text,
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
const route = z.strictObject({ id, campuses: z.array(campus).min(2).max(50) });
const schedules = z
  .array(
    z.strictObject({
      id,
      route,
      table: key,
      time: z.array(z.array(clock.nullable()).max(50)).min(1).max(1440),
      added: z.array(clock).optional(),
      via: z.record(clock, label).optional(),
    }),
  )
  .max(2000);
const bounds = { from: z.iso.date(), until: z.iso.date() };
const table = z.strictObject({
  ...bounds,
  title: label,
  url: source,
  boarding: label.optional(),
  extra: z.boolean(),
  estimatedArrival: z.boolean(),
});
const windowSchema = z.strictObject({
  ...bounds,
  season: z.enum(["term", "summer", "winter"]),
  kind: z.enum(["regular", "holiday", "makeup"]),
  sourceUrl: source,
  services: z.record(
    key,
    z.enum(["auto", "weekday", "saturday", "sunday", "off"]),
  ),
});
const schema = z.strictObject({
  campuses: z.array(campus).min(2).max(500),
  routes: z.array(route).min(1).max(1000),
  weekday_routes: schedules,
  saturday_routes: schedules,
  sunday_routes: schedules,
  calendar: z.strictObject({
    schema: z.literal(1),
    key: busVersionKeySchema,
    tables: z.record(key, table),
    windows: z.array(windowSchema).min(1).max(1500),
  }),
  message: z.strictObject({ message: text, url: source }),
});

function assert(condition: unknown, detail: string): asserts condition {
  if (!condition) throw new Error(`Invalid shuttle calendar: ${detail}`);
}

export function parseBusCalendar(value: unknown): BusStaticPayload {
  const payload = schema.parse(value);
  const { tables, windows } = payload.calendar;
  const stops = new Map(payload.campuses.map((c) => [c.id, JSON.stringify(c)]));
  const routes = new Map(payload.routes.map((r) => [r.id, JSON.stringify(r)]));
  assert(
    stops.size === payload.campuses.length &&
      routes.size === payload.routes.length,
    "duplicate ID",
  );
  for (const r of payload.routes) {
    assert(
      r.campuses.every((c) => stops.get(c.id) === JSON.stringify(c)),
      "route stop mismatch",
    );
    assert(
      new Set(r.campuses.map((c) => c.id)).size === r.campuses.length,
      "repeated stop",
    );
  }

  const tableRoutes = new Map<string, Set<number>>();
  const tablePatterns = new Map<string, Set<string>>();
  for (const day of ["weekday", "saturday", "sunday"] as const) {
    const seen = new Set<string>();
    for (const s of payload[`${day}_routes`]) {
      assert(
        Object.hasOwn(tables, s.table) &&
          routes.get(s.route.id) === JSON.stringify(s.route),
        "unknown source or route",
      );
      const pair = `${s.table}:${s.route.id}`;
      assert(!seen.has(pair), "duplicate route in table");
      seen.add(pair);
      const rowIds = tableRoutes.get(s.table) ?? new Set<number>();
      rowIds.add(s.route.id);
      tableRoutes.set(s.table, rowIds);
      const patterns = tablePatterns.get(s.table) ?? new Set<string>();
      patterns.add(day);
      tablePatterns.set(s.table, patterns);
      const starts = new Set<string>();
      let previous = "";
      for (const row of s.time) {
        assert(
          row.length === s.route.campuses.length && row[0] && row[0] > previous,
          "missing or unordered departure",
        );
        previous = row[0];
        starts.add(previous);
        let last = previous;
        for (const time of row) {
          if (!time) continue;
          assert(time >= last, "decreasing clock");
          last = time;
        }
      }
      assert(
        [...(s.added ?? []), ...Object.keys(s.via ?? {})].every((t) =>
          starts.has(t),
        ),
        "unknown departure annotation",
      );
    }
  }

  let previousEnd = "";
  const used = new Set<string>();
  for (const period of windows) {
    assert(
      period.from > previousEnd && period.until >= period.from,
      "unordered or overlapping windows",
    );
    previousEnd = period.until;
    const active = new Set<number>();
    assert(Object.keys(period.services).length, "empty window");
    for (const [name, pattern] of Object.entries(period.services)) {
      const row = tables[name];
      const ids = tableRoutes.get(name);
      assert(
        ids && row && row.from <= period.from && period.until <= row.until,
        "source outside its validity",
      );
      assert(
        pattern === "auto" ||
          pattern === "off" ||
          tablePatterns.get(name)?.has(pattern),
        "missing pattern",
      );
      used.add(name);
      if (pattern === "off") continue;
      for (const id of ids) {
        assert(!active.has(id), "ambiguous source for route");
        active.add(id);
      }
    }
  }
  assert(Object.keys(tables).length === used.size, "unreferenced source");
  return payload;
}
