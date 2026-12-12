import type { YoungEventSummary } from "@/features/young/server/young-event-service";

// One timer per view. Wake only at the next published boundary, including
// when more results are appended or navigation replaces the current event.
export function createYoungEventClock(
  events: () => readonly YoungEventSummary[],
) {
  let now = $state(Date.now());
  $effect(() => {
    let next = Infinity;
    for (const event of events()) {
      for (const timestamp of [
        event.startAt,
        event.endAt,
        event.applyStartAt,
        event.applyEndAt,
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
