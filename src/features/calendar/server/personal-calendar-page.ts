import { getUserMemberships } from "@/features/subscriptions/server/subscription-memberships";
import { withUserDbReadSnapshot } from "@/lib/db/prisma";
import {
  buildPaginatedResponse,
  normalizePagination,
  type PaginationInput,
} from "@/lib/pagination";
import { personalCalendarItem } from "./personal-calendar-item";
import { parsePersonalCalendarRange } from "./personal-calendar-range";

export { InvalidCalendarRangeError } from "./personal-calendar-range";

import { listUserCalendarEvents } from "./calendar-events";

export async function listPersonalCalendarPage(
  userId: string,
  input: PaginationInput & {
    activitiesOnly?: boolean;
    dateFrom?: string;
    dateTo?: string;
    locale?: string;
  } = {},
) {
  const range = parsePersonalCalendarRange(input);
  const { events, kinds } = await withUserDbReadSnapshot(userId, async () => {
    // The homepage and fully covered term grids already have their academic rows.
    const memberships = input.activitiesOnly
      ? undefined
      : await getUserMemberships(userId);
    const events = await listUserCalendarEvents(userId, {
      ...range,
      locale: input.locale,
      sectionContext: "compact",
      types: input.activitiesOnly ? ["young_event"] : undefined,
      memberships,
    });
    return { events, kinds: memberships?.kinds ?? new Map() };
  });
  const { page, pageSize, skip } = normalizePagination(input);
  const items = events
    .slice(skip, skip + pageSize)
    .map((event) => personalCalendarItem(event, kinds, input.locale));
  return buildPaginatedResponse(items, page, pageSize, events.length);
}
