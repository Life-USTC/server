import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import type {
  BusTimetableData,
  BusTimetableInput,
  BusTimetableSnapshot,
} from "../lib/bus-types";
import { resolveBusService } from "./bus-operating-calendar";
import { getBusPreference } from "./bus-preferences";
import { getBusRelease } from "./bus-release";

type StaticBusTimetableData = Omit<BusTimetableData, "preferences">;

export async function getStaticBusTimetableData(
  input: Omit<BusTimetableInput, "userId">,
): Promise<StaticBusTimetableData | null> {
  const now = shanghaiDayjs(input.now);
  const release = await getBusRelease(input);
  if (!release) return null;
  return {
    ...resolveBusService(
      release,
      input.serviceDate ?? now.format("YYYY-MM-DD"),
      {
        dated: Boolean(input.serviceDate),
        pinned: Boolean(input.versionKey),
      },
    ),
    fetchedAt: now.toISOString(),
  };
}

export async function getBusTimetableData(
  input: BusTimetableInput,
): Promise<BusTimetableData | null> {
  const [data, preference] = await Promise.all([
    getStaticBusTimetableData(input),
    getBusPreference(input.userId ?? null),
  ]);
  if (!data) return null;

  return { ...data, preferences: preference };
}

export async function getBusTimetableSnapshot(
  input: Pick<BusTimetableInput, "locale" | "userId" | "now">,
): Promise<BusTimetableSnapshot | null> {
  const now = shanghaiDayjs(input.now);
  const serviceDate = now.format("YYYY-MM-DD");
  const [release, preferences] = await Promise.all([
    getBusRelease({ locale: input.locale }),
    getBusPreference(input.userId ?? null),
  ]);
  if (!release) return null;

  // A stop can open tomorrow. Validate links against the same release as
  // today's results without sending any trips from another operating day.
  return {
    tables: release.index?.calendar.tables,
    data: {
      ...resolveBusService(release, serviceDate, { dated: true }),
      fetchedAt: now.toISOString(),
      preferences,
      journeyStopIds: release.routes.map((route) =>
        route.stops.map((stop) => stop.campus.id),
      ),
    },
  };
}
