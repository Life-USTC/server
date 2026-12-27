import type { z } from "zod";
import {
  type personalCalendarItemSchema,
  personalCalendarPageSchema,
} from "@/lib/api/schemas/young-workspace-schemas";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";

export type PersonalCalendarItem = z.infer<typeof personalCalendarItemSchema>;

export class PersonalCalendarRequestError extends Error {
  constructor(readonly status: number) {
    super("Calendar request failed");
  }
}

export async function fetchPersonalCalendar(
  dateFrom: string,
  dateTo: string,
  signal: AbortSignal,
  activitiesOnly = false,
) {
  const items = new Map<string, PersonalCalendarItem>();
  let from = dateFrom;
  do {
    // Date-only bounds are inclusive. Semester grids can span more than the
    // API's 366-day limit after padding their first and last weeks.
    const windowEnd = shanghaiDayjs(from).add(365, "day").format("YYYY-MM-DD");
    const to = windowEnd < dateTo ? windowEnd : dateTo;
    let page = 1;
    while (true) {
      signal.throwIfAborted();
      const query = new URLSearchParams({
        dateFrom: from,
        dateTo: to,
        page: String(page),
        pageSize: "100",
      });
      if (activitiesOnly) query.set("activitiesOnly", "true");
      const response = await fetch(`/api/workspace/calendar/events?${query}`, {
        signal,
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!response.ok) throw new PersonalCalendarRequestError(response.status);
      const result = personalCalendarPageSchema.parse(await response.json());
      // An activity overlapping a window boundary appears in both responses.
      for (const item of result.data) items.set(item.id, item);
      if (page >= result.pagination.totalPages) break;
      page++;
    }
    from = shanghaiDayjs(to).add(1, "day").format("YYYY-MM-DD");
  } while (from <= dateTo);
  return [...items.values()];
}
