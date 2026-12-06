import { prisma } from "@/lib/db/prisma";
import { formatShanghaiTimestamp } from "@/lib/time/shanghai-format";
import { youngEventConflictIntervals } from "../lib/young-event-conflict-intervals";
import type { buildYoungEventListQuery } from "./young-event-query";
import type { YoungCalendarEvent } from "./young-event-service";

type EventQuery = ReturnType<typeof buildYoungEventListQuery>;

function calendarDate(value: Date | null): string | null {
  return value == null ? null : formatShanghaiTimestamp(value);
}

export async function readYoungCalendarFacts({
  where,
  unknownWhere,
  dateOrderBy,
}: EventQuery) {
  const [records, unknownDateCount] = await Promise.all([
    prisma.youngEvent.findMany({
      where,
      orderBy: dateOrderBy,
      select: {
        youngId: true,
        name: true,
        startAt: true,
        endAt: true,
        applyStartAt: true,
        applyEndAt: true,
        location: true,
        sourceMissing: true,
        module: true,
        categoryCode: true,
        formCode: true,
        places: true,
      },
    }),
    prisma.youngEvent.count({ where: unknownWhere }),
  ]);
  const data: YoungCalendarEvent[] = records.map((record) => {
    const startAt = calendarDate(record.startAt);
    const endAt = calendarDate(record.endAt);
    return {
      youngId: record.youngId,
      name: record.name,
      startAt,
      endAt,
      applyStartAt: calendarDate(record.applyStartAt),
      applyEndAt: calendarDate(record.applyEndAt),
      location: record.location,
      sourceMissing: record.sourceMissing,
      module: record.module,
      conflictIntervals: youngEventConflictIntervals({
        startAt,
        endAt,
        categoryCode: record.categoryCode,
        formCode: record.formCode,
        places: record.places,
      }),
    };
  });
  return { data, unknownDateCount };
}

export async function readYoungSyncedAt(): Promise<number | null> {
  const state = await prisma.staticImportState.findUnique({
    where: { id: "global" },
    select: { youngSyncedAt: true },
  });
  return state?.youngSyncedAt?.getTime() ?? null;
}
