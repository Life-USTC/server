import type { AppLocale } from "@/i18n/config";
import { getPrisma } from "@/lib/db/prisma";
import { logAppEvent } from "@/lib/log/app-logger";
import type { RoomMapBuilding } from "../lib/room-map-types";
import { loadRoomMapDirectory } from "./room-map-service";

export async function getRoomMapDirectory(locale: AppLocale, rawRoom: string) {
  const { buildings, initialMap } = await loadRoomMapDirectory(rawRoom);
  return {
    buildings: await withCatalogCampuses(locale, buildings),
    initialMap,
  };
}

/** Resolve campus from catalog room identities; do not infer it from room prefixes. */
async function withCatalogCampuses(
  locale: AppLocale,
  buildings: RoomMapBuilding[],
) {
  const codes = buildings.flatMap((building) =>
    building.floors.flatMap((floor) => floor.codes),
  );
  if (codes.length === 0) return buildings;
  const rows = await getPrisma(locale)
    .room.findMany({
      where: { OR: [{ code: { in: codes } }, { nameCn: { in: codes } }] },
      select: {
        code: true,
        nameCn: true,
        building: {
          select: {
            campus: { select: { id: true, namePrimary: true } },
          },
        },
      },
    })
    .catch(() => {
      logAppEvent("warn", "room-map.campus-enrichment-unavailable", {
        operation: "room-campus-read",
      });
      return [];
    });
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
