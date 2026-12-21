import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import type { AppLocale } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { logAppEvent } from "@/lib/log/app-logger";
import { searchTerms } from "@/lib/query-filter-helpers";
import { getCanonicalOrigin } from "@/lib/site-url";
import { normalizeRoomCode } from "../lib/room-code";
import type { RoomMapBuilding, RoomMapMatch } from "../lib/room-map-types";
import { loadRoomMapDirectory } from "./room-map-service";

export async function getRoomMapDirectory(
  locale: AppLocale,
  rawRoom: string,
  search = "",
) {
  const { buildings, initialMap } = await loadRoomMapDirectory(rawRoom);
  const codes = buildings.flatMap((building) =>
    building.floors.flatMap((floor) => floor.codes),
  );
  const rows = codes.length ? await catalogRooms(locale, codes) : [];
  return {
    buildings: search ? buildings : withCatalogCampuses(buildings, rows),
    initialMap,
    matches: search ? matchRooms(buildings, rows, search) : [],
  };
}

// All terms share the same small set of catalog names. Import generation and
// the manifest's actual room codes both affect which names can be used.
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
              campus: { select: { id: true, namePrimary: true } },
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

/** Resolve campus from catalog room identities; do not infer it from room prefixes. */
function withCatalogCampuses(buildings: RoomMapBuilding[], rows: CatalogRooms) {
  return buildings.map((building) => {
    const buildingCodes = new Set(
      building.floors.flatMap((floor) => floor.codes),
    );
    const matches = rows.filter(
      (row) =>
        buildingCodes.has(row.code ?? "") ||
        buildingCodes.has(row.nameCn ?? ""),
    );
    const campuses = new Map(
      matches.flatMap((row) =>
        row.building?.campus
          ? [[row.building.campus.id, row.building.campus] as const]
          : [],
      ),
    );
    const campus =
      campuses.size === 1 && matches.every((row) => row.building?.campus)
        ? [...campuses.values()][0]
        : null;
    return {
      ...building,
      campus: campus?.namePrimary ?? null,
    };
  });
}

// A catalog name can identify an annotated room. A floor rule alone cannot.
function matchRooms(
  buildings: RoomMapBuilding[],
  rows: CatalogRooms,
  search: string,
) {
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
  for (const { building, floors } of buildings) {
    for (const { floor, codes } of floors) {
      for (const code of codes) {
        const entries = aliases.get(code) ?? [];
        const names = [
          code,
          building,
          building + code,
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
    }
  }
  const rank = (code: string) =>
    code === phrase ? 0 : code.startsWith(phrase) ? 1 : 2;
  return matches.sort((a, b) => rank(a.code) - rank(b.code));
}
