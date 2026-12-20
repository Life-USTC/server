import type { YoungEventSummary } from "@/features/young/server/young-event-service";

// Lists only wake at boundaries. Detail also moves its marker each minute.
export function createYoungEventClock(
  events: () => readonly (YoungEventSummary & {
    noticeEndAt?: string | null;
  })[],
  view: "list" | "timeline" = "list",
) {
  let now = $state(Date.now());
  $effect(() => {
    let next = view === "timeline" ? now + 60_000 - (now % 60_000) : Infinity;
    for (const event of events()) {
      for (const timestamp of [
        event.startAt,
        event.endAt,
        event.applyStartAt,
        event.applyEndAt,
        event.noticeEndAt,
      ]) {
        if (!timestamp) continue;
        const time = Date.parse(timestamp);
        if (time > now) next = Math.min(next, time);
      }
    }
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(
      () => {
        now = Date.now();
      },
      Math.min(next - Date.now(), 2_147_483_647),
    );
    return () => window.clearTimeout(timer);
  });
  return () => now;
}
