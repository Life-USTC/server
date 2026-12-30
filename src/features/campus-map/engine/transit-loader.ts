import type { TransitTimetable } from "../server/transit";

export async function fetchTimetable(
  signal: AbortSignal,
): Promise<TransitTimetable> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch("/campus/map/transit", { signal });
      if (!res.ok) throw Error("Transit unavailable");
      // This same-origin endpoint serializes the server timetable projection.
      return (await res.json()) as TransitTimetable;
    } catch (error) {
      if (signal.aborted || attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
}
