import type { getNextBusDepartures } from "@/features/bus/server/bus-service";
import type { listUserCalendarEvents } from "@/features/calendar/server/calendar-events";
import {
  summarizeBusDeparture,
  summarizeExamCard,
  summarizeHomeworkCard,
  summarizeScheduleCard,
  summarizeTodoCard,
} from "./event-summary-cards";

type CalendarEvent = Awaited<ReturnType<typeof listUserCalendarEvents>>[number];
type CalendarEventType =
  | "schedule"
  | "homework_due"
  | "exam"
  | "todo_due"
  | "young_event";
export type SummarizableCalendarEvent = {
  at?: string | Date | null;
  payload: unknown;
  type: CalendarEventType;
};
type BusDeparture = NonNullable<
  Awaited<ReturnType<typeof getNextBusDepartures>>
>["departures"][number];

export function fullCalendarEvent({
  type,
  at,
  endsAt,
  payload,
}: CalendarEvent) {
  return { type, at, endsAt, payload };
}

export function summarizeCalendarEvent(value: SummarizableCalendarEvent) {
  const base = {
    type: value.type,
    at: value.at,
  };
  if (value.type === "schedule") {
    return { ...base, payload: summarizeScheduleCard(value.payload) };
  }
  if (value.type === "homework_due") {
    return { ...base, payload: summarizeHomeworkCard(value.payload) };
  }
  if (value.type === "exam") {
    return { ...base, payload: summarizeExamCard(value.payload) };
  }
  if (value.type === "young_event") return { ...base, payload: value.payload };
  return { ...base, payload: summarizeTodoCard(value.payload) };
}

export function summarizeBusDepartureList(
  departures: readonly BusDeparture[],
  limit: number,
) {
  return departures.slice(0, limit).map(summarizeBusDeparture);
}
