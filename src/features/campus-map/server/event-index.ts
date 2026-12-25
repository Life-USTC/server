import type { PrismaClient } from "@/generated/prisma/client";
import { eventDestinations } from "./locations";

export const eventMapVersion = 1;

// Read without holding locks during address resolution. A concurrent importer
// wins if either address field changed, and the next sweep picks up its edit.
export async function indexEventDestinations(db: PrismaClient) {
  const pending = await db.youngEvent.findMany({
    where: { mapVersion: { lt: eventMapVersion }, startAt: { not: null } },
    select: { id: true, location: true, places: true },
    orderBy: { id: "desc" },
    take: 500,
  });
  if (!pending.length) return;
  const batch = pending.map(({ id, location, places }) => ({
    id,
    location,
    places,
    ids: [
      ...new Set(
        eventDestinations(location, places).links.map((link) => link.id),
      ),
    ],
  }));
  const processed = await db.$executeRaw`
    UPDATE "YoungEvent" e
    SET "mapPlaceIds" = b.ids, "mapVersion" = ${eventMapVersion}
    FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
      AS b(id int, location text, places jsonb, ids text[])
    WHERE e.id = b.id AND e."mapVersion" < ${eventMapVersion}
      AND e.location IS NOT DISTINCT FROM b.location
      AND NULLIF(e.places, 'null'::jsonb) IS NOT DISTINCT FROM b.places
  `;
  return { processed };
}
