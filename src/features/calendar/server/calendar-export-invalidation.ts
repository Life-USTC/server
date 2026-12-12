import {
  invalidateUserCalendarExportCache,
  noteUserCalendarWrite,
} from "@/features/calendar/server/calendar-export-cache";
import {
  scheduleSectionCalendarExportRebuild,
  scheduleUserCalendarExportRebuild,
} from "@/features/calendar/server/calendar-export-queue";

export { invalidateUserCalendarExportCache };

/**
 * After a user-scoped write, enqueue an ICS rebuild (overwrite KV) instead of
 * waitUntil delete/fan-out.
 */
export function scheduleInvalidateUserCalendarExportCache(userId: string) {
  noteUserCalendarWrite(userId);
  scheduleUserCalendarExportRebuild(userId);
}

/**
 * After a section-scoped write, enqueue one section rebuild message. The queue
 * consumer expands subscribers and rebuilds (no N deletes in waitUntil).
 */
export function scheduleInvalidateCalendarExportsForSection(sectionId: number) {
  scheduleSectionCalendarExportRebuild(sectionId);
}
