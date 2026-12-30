import { campusRooms } from "@/features/campus-map/server/classroom-rooms";
import { cachedCatalogRuntimeData } from "@/features/catalog/server/catalog-runtime-cache";
import type { AppLocale } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { logAppEvent } from "@/lib/log/app-logger";
import { searchTerms } from "@/lib/query-filter-helpers";
import { getCanonicalOrigin } from "@/lib/site-url";
import { normalizeRoomCode } from "../lib/room-code";
import type { RoomMapMatch } from "../lib/room-map-types";

const codes = [...campusRooms.keys()];
const inventoryKey = JSON.stringify(codes);
const emptyCatalog: [] = [];

export async function getRoomMapDirectory(
  locale: AppLocale,
  search: string,
  limit: number,
) {
  const rows = codes.length ? await catalogRooms(locale) : emptyCatalog;
  let index = roomIndexes.get(rows);
  if (!index) {
    index = indexRooms(rows);
    roomIndexes.set(rows, index);
  }
  return matchRooms(index, search, limit);
}

// All terms share the same small set of catalog names. Import generation and
// the campus map inventory both affect which names can be used.
function catalogRooms(locale: AppLocale) {
  return cachedCatalogRuntimeData(
    "catalog:room-map-directory",
    `[${JSON.stringify(locale)},${inventoryKey}]`,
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
    return emptyCatalog;
  });
}

type CatalogRooms = Awaited<ReturnType<typeof catalogRooms>>[number][];

// Reuse the index for the cached catalog rows without changing their lifetime.
const roomIndexes = new WeakMap<CatalogRooms, ReturnType<typeof indexRooms>>();

// Catalog names enrich only classrooms present on the campus map.
function indexRooms(rows: CatalogRooms) {
  const aliases = new Map<string, CatalogRooms>();
  for (const row of rows) {
    for (const code of new Set([row.code, row.nameCn])) {
      const entries = aliases.get(code);
      if (entries) entries.push(row);
      else aliases.set(code, [row]);
    }
  }
  return [...campusRooms.values()]
    .map(({ code, building, floor, aliases: roomNames }) => {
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
      const label = entries.length === 1 ? entries[0]?.namePrimary : null;
      const room: RoomMapMatch = {
        code,
        building,
        floor,
        name: label && label !== code ? label : null,
      };
      return { room, names };
    })
    .sort((a, b) => a.room.code.localeCompare(b.room.code));
}

function matchRooms(
  index: ReturnType<typeof indexRooms>,
  search: string,
  limit: number,
) {
  const phrase = normalizeRoomCode(search);
  const terms = searchTerms(phrase);
  const exact: RoomMapMatch[] = [];
  const prefixes: RoomMapMatch[] = [];
  const substrings: RoomMapMatch[] = [];
  for (const { room, names } of index) {
    const matches =
      room.code === phrase
        ? exact
        : room.code.startsWith(phrase)
          ? prefixes
          : substrings;
    if (
      matches.length < limit &&
      terms.every((term) => names.some((name) => name.includes(term)))
    ) {
      matches.push(room);
    }
  }
  return [...exact, ...prefixes, ...substrings].slice(0, limit);
}
