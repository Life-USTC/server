import type { AppLocale } from "@/i18n/config";
import type { getPrisma } from "@/lib/db/prisma";
import { toLocalizedNameDto } from "@/lib/localized-name";

type NameColumns = Parameters<typeof toLocalizedNameDto>[0];
type RoomLocationRow = NameColumns & {
  id: number;
  code: string;
  building: (NameColumns & { campus: NameColumns | null }) | null;
};

export async function loadSectionPageScheduleRooms(
  db: ReturnType<typeof getPrisma>,
  jwId: number,
  locale: AppLocale,
) {
  const rooms = await db.$queryRaw<RoomLocationRow[]>`
    SELECT room.id, room.code, room."nameCn", room."nameEn",
      CASE WHEN building.id IS NOT NULL THEN json_build_object(
        'nameCn', building."nameCn", 'nameEn', building."nameEn",
        'campus', CASE WHEN campus.id IS NOT NULL THEN json_build_object(
          'nameCn', campus."nameCn", 'nameEn', campus."nameEn"
        ) END
      ) END AS building
    FROM "Room" room
    LEFT JOIN "Building" building ON building.id = room."buildingId"
    LEFT JOIN "Campus" campus ON campus.id = building."campusId"
    WHERE room.id IN (
      SELECT meeting."roomId"
      FROM "Section" section
      JOIN "Schedule" meeting ON meeting."sectionId" = section.id
      WHERE section."jwId" = ${jwId}
    )
  `;

  return new Map(
    rooms.map(({ id, code, building, ...name }) => [
      id,
      {
        code,
        ...toLocalizedNameDto(name, locale),
        building: building && {
          ...toLocalizedNameDto(building, locale),
          campus:
            building.campus && toLocalizedNameDto(building.campus, locale),
        },
      },
    ]),
  );
}
