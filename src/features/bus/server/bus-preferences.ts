import { withUserDbContext } from "@/lib/db/prisma";
import type {
  BusPreferencePayload,
  BusUserPreferenceSummary,
} from "../lib/bus-types";
import { getPublishedBusRelease } from "./bus-release";

type SaveBusPreferenceResult =
  | { ok: true; preference: BusUserPreferenceSummary }
  | { ok: false; error: string };

export async function getBusPreference(
  userId: string | null,
): Promise<BusUserPreferenceSummary | null> {
  if (!userId) return null;
  userId = userId.trim();
  if (!userId) return null;

  const preference = await withUserDbContext(userId, (tx) =>
    tx.busUserPreference.findUnique({ where: { userId } }),
  );

  if (!preference) {
    return {
      preferredOriginCampusId: null,
      preferredDestinationCampusId: null,
      showDepartedTrips: false,
    };
  }

  return {
    preferredOriginCampusId: preference.preferredOriginCampusId,
    preferredDestinationCampusId: preference.preferredDestinationCampusId,
    showDepartedTrips: preference.showDepartedTrips,
  };
}

export async function saveBusPreference(
  userId: string,
  payload: BusPreferencePayload,
): Promise<SaveBusPreferenceResult> {
  userId = userId.trim();
  if (!userId) throw new Error("Bus preference user ID is required");
  const { preferredOriginCampusId: from, preferredDestinationCampusId: to } =
    payload;
  const campuses =
    from === null && to === null
      ? []
      : (await getPublishedBusRelease("zh-cn")).campuses.filter(
          ({ id }) => id === from || id === to,
        );
  if (from !== null && !campuses.some(({ id }) => id === from)) {
    return { ok: false, error: "Unknown preferred origin campus" };
  }
  if (to !== null && !campuses.some(({ id }) => id === to)) {
    return { ok: false, error: "Unknown preferred destination campus" };
  }

  const data = {
    preferredOriginCampusId: payload.preferredOriginCampusId,
    preferredDestinationCampusId: payload.preferredDestinationCampusId,
    showDepartedTrips: payload.showDepartedTrips,
  };

  await withUserDbContext(userId, async (tx) => {
    // Preference FKs may reference stops introduced by a newer publication.
    if (campuses.length) {
      await tx.busCampus.createMany({
        data: campuses.map(({ id, nameCn, nameEn, latitude, longitude }) => ({
          id,
          nameCn,
          nameEn,
          latitude,
          longitude,
        })),
        skipDuplicates: true,
      });
    }
    await tx.busUserPreference.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  });

  return {
    ok: true,
    preference: { ...data } satisfies BusUserPreferenceSummary,
  };
}
