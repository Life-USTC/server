import { getUserMemberships } from "@/features/subscriptions/server/subscription-memberships";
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
    dateFrom?: string;
    dateTo?: string;
    locale?: string;
  } = {},
) {
  const range = parsePersonalCalendarRange(input);
  const memberships = await getUserMemberships(userId);
  const events = await listUserCalendarEvents(userId, {
    ...range,
    locale: input.locale,
    sectionContext: "compact",
    memberships,
  });
  const items = events.map((event) =>
    personalCalendarItem(event, memberships.kinds, input.locale),
  );
  const { page, pageSize, skip } = normalizePagination(input);
  return buildPaginatedResponse(
    items.slice(skip, skip + pageSize),
    page,
    pageSize,
    items.length,
  );
}
