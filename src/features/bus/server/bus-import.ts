import { writeAuditLog } from "@/lib/audit/write-audit-log";
import { withUserDbContext } from "@/lib/db/prisma";
import {
  checksumBusPayload,
  inferBusEffectiveFrom,
  inferBusVersionKey,
  inferBusVersionTitle,
} from "../lib/bus-import-metadata";
import type { BusImportOptions } from "../lib/bus-import-options";
import type { BusImportResult, BusStaticPayload } from "../lib/bus-types";
import {
  disablePreviousBusScheduleVersions,
  findExistingBusScheduleVersion,
  refreshExistingBusScheduleVersion,
  upsertImportedBusScheduleVersion,
} from "./bus-import-version-upsert";
import {
  assertBusRouteConsistency,
  createBusTripsForDayType,
  upsertBusCampuses,
  upsertBusRoutes,
} from "./bus-import-writes";

import { activeBusFingerprint } from "./bus-release-review";

export class BusReviewChangedError extends Error {}

export type BusImportStage =
  | "lock-versions"
  | "audit"
  | "find-existing-version"
  | "refresh-existing-version"
  | "disable-previous-versions"
  | "upsert-campuses"
  | "upsert-routes"
  | "upsert-version"
  | "create-weekday-trips"
  | "create-saturday-trips"
  | "create-sunday-trips";

export class BusImportStageError extends Error {
  readonly stage: BusImportStage;

  constructor(stage: BusImportStage, cause: unknown) {
    const detail = cause instanceof Error ? `: ${cause.message}` : "";
    super(`Bus import failed at ${stage}${detail}`, { cause });
    this.name = "BusImportStageError";
    this.stage = stage;
  }
}

export function getBusImportFailureStage(error: unknown) {
  return error instanceof BusImportStageError ? error.stage : undefined;
}

export async function importBusStaticPayload(
  payload: BusStaticPayload,
  actor: { userId: string; requestId: string },
  options?: BusImportOptions,
): Promise<BusImportResult | null> {
  assertBusRouteConsistency(payload);

  const checksum = await checksumBusPayload(payload);
  if (payload.calendar && options?.reviewed?.checksum !== checksum)
    throw new BusReviewChangedError();
  const versionKey = inferBusVersionKey(payload, options?.versionKey);
  const versionTitle = inferBusVersionTitle(payload, options?.versionTitle);
  const effectiveFrom = inferBusEffectiveFrom(payload, options?.effectiveFrom);
  const until = payload.calendar?.windows.at(-1)?.until;
  const effectiveUntil =
    options?.effectiveUntil ?? (until ? new Date(until) : null);

  return withUserDbContext(actor.userId, async (tx) => {
    let stage: BusImportStage = "lock-versions";
    try {
      const [lock] = await tx.$queryRaw<Array<{ allowed: boolean }>>`
        SELECT public.lock_bus_schedule_versions() AS allowed
      `;
      if (!lock?.allowed) return null;

      if (options?.reviewed) {
        const active = await tx.busScheduleVersion.findMany({
          where: { isEnabled: true },
          select: { id: true, checksum: true, updatedAt: true },
        });
        if ((await activeBusFingerprint(active)) !== options.reviewed.active)
          throw new BusReviewChangedError();
      }

      stage = "find-existing-version";
      const existing = await findExistingBusScheduleVersion(tx, {
        checksum,
        versionKey,
      });

      // Published calendar keys are immutable. Use version activation for rollbacks.
      if (payload.calendar && existing) throw new BusReviewChangedError();
      if (existing) {
        stage = "refresh-existing-version";
        await refreshExistingBusScheduleVersion(tx, {
          checksum,
          effectiveFrom,
          effectiveUntil,
          existingId: existing.id,
          payload,
          versionKey,
          versionTitle,
        });
      }

      if (options?.disablePreviousVersions !== false) {
        stage = "disable-previous-versions";
        await disablePreviousBusScheduleVersions(tx, {
          existingId: existing?.id,
          versionKey,
        });
      }

      stage = "upsert-campuses";
      await upsertBusCampuses(tx, payload);
      stage = "upsert-routes";
      await upsertBusRoutes(tx, payload);

      stage = "upsert-version";
      const version = await upsertImportedBusScheduleVersion(tx, {
        checksum,
        effectiveFrom,
        effectiveUntil,
        existingId: existing?.id,
        payload,
        versionKey,
        versionTitle,
      });

      stage = "create-weekday-trips";
      const weekdayTrips = await createBusTripsForDayType(
        tx,
        version.id,
        "weekday",
        payload.weekday_routes,
      );
      stage = "create-saturday-trips";
      const saturdayTrips = await createBusTripsForDayType(
        tx,
        version.id,
        "saturday",
        payload.saturday_routes,
      );
      stage = "create-sunday-trips";
      const sundayTrips = await createBusTripsForDayType(
        tx,
        version.id,
        "sunday",
        payload.sunday_routes,
      );

      const counts = {
        campuses: payload.campuses.length,
        routes: payload.routes.length,
        trips: weekdayTrips + saturdayTrips + sundayTrips,
      };
      stage = "audit";
      await writeAuditLog(
        {
          action: "admin_bus_import",
          channel: "web",
          ...actor,
          targetId: String(version.id),
          targetType: "bus_schedule_version",
          metadata: counts,
        },
        tx,
      );
      return { versionId: version.id, versionKey: version.key, ...counts };
    } catch (error) {
      if (error instanceof BusReviewChangedError) throw error;
      throw new BusImportStageError(stage, error);
    }
  });
}
