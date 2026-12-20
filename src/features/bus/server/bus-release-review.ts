import { sha256Hex } from "@/lib/crypto/web-crypto";
import { checksumBusPayload } from "../lib/bus-import-metadata";
import type { BusLocale, BusStaticPayload } from "../lib/bus-types";

type ReleaseStamp = { id: number; checksum: string; updatedAt: Date };

export function activeBusFingerprint(active: ReleaseStamp[]) {
  return sha256Hex(
    JSON.stringify(
      active.map((v) => [v.id, v.checksum, v.updatedAt.toISOString()]).sort(),
    ),
  );
}

const patterns = ["weekday", "saturday", "sunday"] as const;

type ReviewRow = {
  route: string;
  pattern: (typeof patterns)[number];
  times: string;
};

function snapshot(payload: BusStaticPayload, table?: string) {
  const rows = new Map<string, ReviewRow>();
  for (const day of patterns) {
    for (const schedule of payload[`${day}_routes`] ?? []) {
      if (table !== undefined && schedule.table !== table) continue;
      for (const times of schedule.time) {
        rows.set(`${day}/${schedule.route.id}/${times[0]}`, {
          route: schedule.route.campuses.map((c) => c.name).join(" → "),
          pattern: day,
          times: times.map((t) => t ?? "—").join(" · "),
        });
      }
    }
  }
  return rows;
}

function compareTable(
  payload: BusStaticPayload,
  key: string,
  prior?: BusStaticPayload,
) {
  const table = payload.calendar?.tables[key];
  const previousTable =
    prior?.calendar &&
    Object.entries(prior.calendar.tables)
      .filter(
        ([name, row]) =>
          name === key ||
          (row.title["zh-cn"] === table?.title["zh-cn"] &&
            row.from <= (table?.from ?? "")),
      )
      .sort(([a, left], [b, right]) =>
        a === key ? -1 : b === key ? 1 : right.from.localeCompare(left.from),
      )[0];
  const next = snapshot(payload, key);
  const before =
    prior && (!prior.calendar || previousTable)
      ? snapshot(prior, previousTable?.[0])
      : new Map<string, ReviewRow>();
  const ids = new Set([...next.keys()].map((k) => k.split("/")[1]));
  const changes = [];
  for (const [id, row] of next) {
    const old = before.get(id);
    if (old?.times !== row.times || old?.route !== row.route) {
      changes.push({ ...row, before: old?.times ?? null, after: row.times });
    }
  }
  for (const [id, row] of before) {
    if (!next.has(id) && (previousTable || ids.has(id.split("/")[1]))) {
      changes.push({ ...row, before: row.times, after: null });
    }
  }
  return changes;
}

export async function reviewBusCalendar(
  payload: BusStaticPayload,
  active: (ReleaseStamp & { rawJson: unknown })[],
  versions: { key: string; checksum: string; isEnabled: boolean }[],
  locale: BusLocale,
) {
  const calendar = payload.calendar;
  if (!calendar) throw new Error("Missing shuttle calendar");
  const checksum = await checksumBusPayload(payload);
  const existing = versions.find(
    (v) => v.key === calendar.key || v.checksum === checksum,
  );
  const prior = active[0]?.rawJson as BusStaticPayload | undefined;
  return {
    checksum,
    active: await activeBusFingerprint(active),
    key: calendar.key,
    state: !existing
      ? "new"
      : existing.checksum !== checksum
        ? "conflict"
        : existing.isEnabled
          ? "published"
          : "inactive",
    from: calendar.windows[0].from,
    until: calendar.windows.at(-1)?.until,
    windows: calendar.windows.map((w) => ({
      from: w.from,
      until: w.until,
      season: w.season,
      kind: w.kind,
      sourceUrl: w.sourceUrl,
      lines: Object.entries(w.services).map(([key, pattern]) => ({
        name: calendar.tables[key].title[locale],
        pattern,
      })),
    })),
    removed: Object.entries(prior?.calendar?.tables ?? {})
      .filter(([key]) => !Object.hasOwn(calendar.tables, key))
      .map(([, t]) => t.title[locale]),
    tables: Object.entries(calendar.tables)
      .map(([key, table]) => ({
        key,
        title: table.title[locale],
        url: table.url,
        from: table.from,
        until: table.until,
        boarding: table.boarding?.[locale],
        extra: table.extra,
        changes: compareTable(payload, key, prior),
      }))
      .sort((a, b) => b.from.localeCompare(a.from)),
  } as const;
}
