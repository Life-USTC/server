import { campusRooms } from "@/features/campus-map/server/classroom-rooms";
import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import type { AppLocale } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { logAppEvent } from "@/lib/log/app-logger";
import { searchTerms } from "@/lib/query-filter-helpers";
import { getCanonicalOrigin } from "@/lib/site-url";
import { normalizeRoomCode } from "../lib/room-code";
import type { RoomMapMatch } from "../lib/room-map-types";

export async function getRoomMapDirectory(locale: AppLocale, search: string) {
  const codes = [...campusRooms.keys()];
  const rows = codes.length ? await catalogRooms(locale, codes) : [];
  return matchRooms(rows, search);
}

// All terms share the same small set of catalog names. Import generation and
// the campus map inventory both affect which names can be used.
function catalogRooms(locale: AppLocale, codes: string[]) {
  return cachedCatalogRuntimeData(
    "catalog:room-map-directory",
    JSON.stringify([locale, codes]),
    getCanonicalOrigin(),
    () =>
      getPrisma(locale).room.findMany({
        where: { OR: [{ code: { in: codes } }, { nameCn: { in: codes } }] },
        select: {
          code: true,
          nameCn: true,
          nameEn: true,
          namePrimary: true,
          building: {
            select: {
              nameCn: true,
              nameEn: true,
            },
          },
        },
      }),
  ).catch(() => {
    logAppEvent("warn", "room-map.campus-enrichment-unavailable", {
      operation: "room-campus-read",
    });
    return [];
  });
}

type CatalogRooms = Awaited<ReturnType<typeof catalogRooms>>[number][];

// Catalog names enrich only classrooms present on the campus map.
function matchRooms(rows: CatalogRooms, search: string) {
  const aliases = new Map<string, CatalogRooms>();
  for (const row of rows) {
    for (const code of new Set([row.code, row.nameCn])) {
      const entries = aliases.get(code);
      if (entries) entries.push(row);
      else aliases.set(code, [row]);
    }
  }
  const phrase = normalizeRoomCode(search);
  const terms = searchTerms(phrase);
  const matches: RoomMapMatch[] = [];
  for (const {
    code,
    building,
    floor,
    aliases: roomNames,
  } of campusRooms.values()) {
    const entries = aliases.get(code) ?? [];
    const names = [
      code,
      building,
      building + code,
      code.replaceAll("-", ""),
      ...roomNames,
      ...entries.flatMap((row) => [
        row.nameCn,
        row.nameEn,
        row.building?.nameCn,
        row.building?.nameEn,
      ]),
    ]
      .filter((name): name is string => Boolean(name))
      .map(normalizeRoomCode);
    if (!terms.every((term) => names.some((name) => name.includes(term))))
      continue;
    const label = entries.length === 1 ? entries[0]?.namePrimary : null;
    matches.push({
      code,
      building,
      floor,
      name: label && label !== code ? label : null,
    });
  }
  const rank = (code: string) =>
    code === phrase ? 0 : code.startsWith(phrase) ? 1 : 2;
  return matches.sort(
    (a, b) => rank(a.code) - rank(b.code) || a.code.localeCompare(b.code),
  );
}
