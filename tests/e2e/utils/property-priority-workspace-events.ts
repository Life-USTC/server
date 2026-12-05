import { expect, type Locator, type Page } from "@playwright/test";
import { gotoAndWaitForReady } from "./page-ready";
import {
  assertInternalPriorityFieldAbsent,
  assertPriorityView,
  type PriorityField,
} from "./property-priority";
import type { WorkspacePriorityFixture } from "./property-priority-workspace-fixture";

type Locale = "zh-cn" | "en-us";
type Kind = "class" | "exam" | "homework" | "todo" | "activity";
const local = (
  item: { nameCn: string; nameEn: string | null },
  locale: Locale,
) => (locale === "en-us" ? (item.nameEn ?? item.nameCn) : item.nameCn);
const field = (locator: Locator, expected: string | RegExp): PriorityField => ({
  locator,
  expected,
});
const text = (scope: Locator, expected: string | RegExp) =>
  field(scope.getByText(expected).filter({ visible: true }).first(), expected);

function calendarUrl(
  data: WorkspacePriorityFixture,
  mode: string,
  date: string,
) {
  return `/workspace/calendar?calendarView=${mode}&calendarDay=${date}&calendarWeek=${date}&calendarMonth=${date.slice(0, 7)}&calendarSemester=${data.semester.id}`;
}

async function checkEvent(
  page: Page,
  data: WorkspacePriorityFixture,
  locale: Locale,
  kind: Kind,
) {
  const scope = page.getByTestId("calendar-agenda").locator("section");
  // Activity results rebuild the calendar, including dates without activities.
  // Wait for that render before scrolling to and measuring an event's fields.
  await expect(scope).toBeVisible();
  const calendar = scope.locator("xpath=ancestor::section[1]");
  await expect(calendar.getByRole("status")).toHaveCount(0);
  await expect(calendar.getByRole("alert")).toHaveCount(0);
  const courseName = local(data.catalog.courses[0], locale);
  const title =
    kind === "activity"
      ? data.activity.name
      : kind === "todo"
        ? data.todo.title
        : kind === "homework"
          ? data.homework.title
          : courseName;
  const href =
    kind === "activity"
      ? `/catalog/young-events/${data.activity.youngId}`
      : kind === "class"
        ? `/catalog/sections/${data.section.jwId}/schedule`
        : kind === "exam"
          ? "/workspace/exams"
          : kind === "todo"
            ? "/workspace/todos"
            : undefined;
  const event = (
    href ? scope.locator(`a[href="${href}"]`) : scope.getByRole("link")
  )
    .filter({ hasText: title })
    .first();
  const identity = event.locator(".record-title");
  const primary: Record<string, PriorityField> = {
    "event.title": field(identity, title),
  };
  if (kind === "activity") {
    primary["event.startAt"] = text(event, "17:00");
    primary["event.endAt"] = text(event, "18:00");
  } else if (kind === "class" || kind === "exam") {
    primary["event.startAt"] = text(
      event,
      kind === "class" ? "08:00" : "14:00",
    );
    primary["event.endAt"] = text(event, kind === "class" ? "09:35" : "16:00");
  } else
    primary["event.dueAt"] = text(
      event,
      kind === "homework" ? "12:30" : "11:45",
    );
  const secondary: Record<string, PriorityField> = {};
  if (kind === "class")
    secondary["event.location"] = text(event, local(data.room, locale));
  if (kind === "exam")
    secondary["event.location"] = text(
      event,
      `ExamRoom-${data.catalog.marker}`,
    );
  if (kind === "activity")
    secondary["event.location"] = text(event, data.activity.location ?? "");
  const id =
    kind === "activity"
      ? `young-${data.activity.youngId}`
      : kind === "class"
        ? `session-${data.schedule.id}`
        : `${kind}-${data[kind].id}`;
  await assertPriorityView({
    scope: event,
    identity,
    primary,
    secondary,
    tertiary: { "event.id": { value: id } },
  });
  if (kind === "class") {
    await assertInternalPriorityFieldAbsent(scope, { value: id });
    const day = scope;
    const date = day.getByRole("heading");
    await assertPriorityView({
      scope: day,
      identity,
      primary: {
        "section.course.namePrimary": field(identity, title),
        "schedule.date": field(
          date,
          new RegExp(String(Number(data.today.slice(8)))),
        ),
        "schedule.startTime": text(event, "08:00"),
        "schedule.endTime": text(event, "09:35"),
      },
      secondary: {
        "schedule.room.namePrimary": secondary["event.location"],
      },
      tertiary: { "schedule.id": { value: String(data.schedule.id) } },
    });
  }
}

/** Distinct event payloads and the real responsive layouts; no hidden grid counts as mobile evidence. */
export async function checkWorkspaceEventPriorityViews(
  page: Page,
  data: WorkspacePriorityFixture,
  locale: Locale,
  width: number,
) {
  await gotoAndWaitForReady(page, calendarUrl(data, "day", data.today));
  await expect(
    page.locator(
      `section a[href="/catalog/young-events/${data.activity.youngId}"]`,
    ),
  ).toBeVisible();
  const summaries = page.locator(`[data-date="${data.today}"] .summaries`);
  if (width >= 1280) await expect(summaries).toBeVisible();
  else await expect(summaries).toBeHidden();
  for (const kind of ["class", "homework", "todo", "activity"] as const)
    await checkEvent(page, data, locale, kind);
  await gotoAndWaitForReady(page, calendarUrl(data, "day", data.tomorrow));
  await checkEvent(page, data, locale, "exam");
}
