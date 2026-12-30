import assert from "node:assert/strict";
import { test } from "node:test";
import type { BusRelease } from "@/features/bus/server/bus-operating-calendar";
import { mapTransit } from "./transit";

function release(title: string): BusRelease {
  return {
    locale: "zh-cn",
    version: {
      id: 1,
      key: "winter",
      title: "校车",
      effectiveFrom: "2026-12-25",
      effectiveUntil: "2026-12-26",
      importedAt: "2026-12-24T00:00:00.000Z",
      notice: null,
    },
    campuses: [],
    routes: [],
    trips: [],
    availableVersions: [],
    notice: null,
    index: {
      calendar: {
        schema: 1,
        key: "winter",
        windows: [
          {
            from: "2026-12-25",
            until: "2026-12-26",
            season: "winter",
            kind: "holiday",
            sourceUrl: "https://example.test/calendar",
            services: { winter: "off" },
          },
        ],
        tables: {
          winter: {
            title: { "zh-cn": title, "en-us": "Shuttle" },
            boarding: {
              "zh-cn": "教学楼旁上车",
              "en-us": "Board by the teaching building",
            },
            from: "2026-12-25",
            until: "2026-12-26",
            url: "https://example.test/timetable",
            extra: false,
            estimatedArrival: false,
          },
        },
      },
      routesByTable: { winter: [] },
      tableByTrip: {},
    },
  };
}

test("map transit reuses UTF-8 bytes for the same published release", () => {
  const current = release("假期班车");
  const bytes = mapTransit(current);
  assert.equal(mapTransit(current), bytes);

  const text = new TextDecoder().decode(bytes);
  assert.ok(bytes.byteLength > text.length);
  assert.deepEqual(JSON.parse(text), {
    dates: {
      "2026-12-25": [0, "winter", "holiday"],
      "2026-12-26": [1, "winter", "holiday"],
    },
    patterns: [[], []],
    key: "winter",
    routes: {},
    trips: {},
    meta: {
      winter: {
        name: "假期班车",
        nameEn: "Shuttle",
        url: "https://example.test/timetable",
        from: "2026-12-25",
        until: "2026-12-26",
        extra: false,
        estimated: false,
        boarding: "教学楼旁上车",
        boardingEn: "Board by the teaching building",
      },
    },
  });

  const replacement = release("调整后的班车");
  assert.match(
    new TextDecoder().decode(mapTransit(replacement)),
    /调整后的班车/,
  );
});

test("map transit can recover after projection fails", () => {
  const current = release("假期班车");
  const index = current.index;
  current.index = undefined;
  assert.throws(
    () => mapTransit(current),
    /Published bus calendar has no service index/,
  );

  current.index = index;
  assert.ok(mapTransit(current).byteLength > 0);
});
