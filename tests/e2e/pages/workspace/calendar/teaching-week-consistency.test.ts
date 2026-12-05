import { expect, type Locator, type Page } from "@playwright/test";
import {
  type CalendarFixture,
  test,
} from "../../../utils/calendar-presentation-fixture";
import { gotoAndWaitForReady } from "../../../utils/page-ready";

type Locale = "en-us" | "zh-cn";
type Meeting = {
  date: string;
  weekday: number;
  week: number;
  place: string;
};

// The semester really begins April 8. April 29 and May 1 share a Sunday week,
// while the explicitly dated May 12 makeup retains stored teaching week 4.
const meetings: Meeting[] = [
  { date: "2026-04-08", weekday: 3, week: 1, place: "First teaching room" },
  { date: "2026-04-29", weekday: 3, week: 8, place: "Calendar teaching room" },
  {
    date: "2026-05-01",
    weekday: 5,
    week: 8,
    place: "Cross-month teaching room",
  },
  { date: "2026-05-12", weekday: 2, week: 4, place: "Makeup teaching room" },
];

function academicUrl(fixture: CalendarFixture, date: string) {
  const url = new URL(fixture.academicUrl("day"), fixture.origin);
  url.searchParams.set("calendarDay", date);
  url.searchParams.set("calendarWeek", date);
  url.searchParams.set("calendarMonth", date.slice(0, 7));
  // Preserve the fixture's semester and fixed snapshotAt verbatim.
  return `${url.pathname}${url.search}`;
}

async function expectUnclipped(locator: Locator) {
  await locator.scrollIntoViewIfNeeded();
  await expect(locator).toBeVisible();
  const geometry = await locator.evaluate((element) => {
    type Clip = {
      left: number;
      top: number;
      right: number;
      bottom: number;
      details: Record<string, unknown>;
    };
    const observations: Array<Record<string, unknown>> = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let text = walker.nextNode();
    let lineCount = 0;
    const clipped: Array<{
      left: number;
      top: number;
      right: number;
      bottom: number;
    }> = [];
    while (text) {
      if (text.textContent?.trim()) {
        const clips: Clip[] = [
          {
            left: 0,
            top: 0,
            right: innerWidth,
            bottom: innerHeight,
            details: { tag: "viewport" },
          },
        ];
        const ancestors: Array<Record<string, unknown>> = [];
        for (
          let ancestor: Element | null = text.parentElement;
          ancestor;
          ancestor = ancestor.parentElement
        ) {
          const style = getComputedStyle(ancestor);
          const box = ancestor.getBoundingClientRect();
          const clipX = /^(auto|scroll|hidden|clip)$/.test(style.overflowX);
          const clipY = /^(auto|scroll|hidden|clip)$/.test(style.overflowY);
          const details = {
            tag: ancestor.tagName,
            id: ancestor.id,
            className: ancestor.getAttribute("class"),
            overflowX: style.overflowX,
            overflowY: style.overflowY,
            bcr: {
              left: box.left,
              top: box.top,
              right: box.right,
              bottom: box.bottom,
            },
            client: {
              left: ancestor.clientLeft,
              top: ancestor.clientTop,
              width: ancestor.clientWidth,
              height: ancestor.clientHeight,
            },
            border: {
              left: style.borderLeftWidth,
              top: style.borderTopWidth,
              right: style.borderRightWidth,
              bottom: style.borderBottomWidth,
            },
          };
          ancestors.push(details);
          // Root overflow is propagated to the viewport already checked above;
          // its document BCR scrolls and is not a second viewport clip.
          if ((clipX || clipY) && ancestor !== document.documentElement) {
            // Preserve fractional padding-box bounds. clientWidth/clientHeight
            // round to integers and cannot define the text clipping rectangle.
            const borderLeft = Number.parseFloat(style.borderLeftWidth) || 0;
            const borderRight = Number.parseFloat(style.borderRightWidth) || 0;
            const borderTop = Number.parseFloat(style.borderTopWidth) || 0;
            const borderBottom =
              Number.parseFloat(style.borderBottomWidth) || 0;
            const scrollbarWidth =
              ancestor instanceof HTMLElement &&
              /^(auto|scroll)$/.test(style.overflowY)
                ? Math.max(
                    0,
                    ancestor.offsetWidth -
                      ancestor.clientWidth -
                      borderLeft -
                      borderRight,
                  )
                : 0;
            const scrollbarHeight =
              ancestor instanceof HTMLElement &&
              /^(auto|scroll)$/.test(style.overflowX)
                ? Math.max(
                    0,
                    ancestor.offsetHeight -
                      ancestor.clientHeight -
                      borderTop -
                      borderBottom,
                  )
                : 0;
            clips.push({
              left: clipX ? box.left + borderLeft : -Infinity,
              right: clipX
                ? box.right - borderRight - scrollbarWidth
                : Infinity,
              top: clipY ? box.top + borderTop : -Infinity,
              bottom: clipY
                ? box.bottom - borderBottom - scrollbarHeight
                : Infinity,
              details,
            });
          }
        }
        const range = document.createRange();
        range.selectNodeContents(text);
        for (const rect of range.getClientRects()) {
          if (!rect.width || !rect.height) continue;
          lineCount++;
          observations.push({
            text: text.textContent,
            rect: {
              left: rect.left,
              top: rect.top,
              right: rect.right,
              bottom: rect.bottom,
            },
            ancestors,
            clipping: clips,
          });
          // Text lines must fit the viewport and every clipping padding box.
          if (
            clips.some(
              (clip) =>
                rect.left < clip.left ||
                rect.right > clip.right ||
                rect.top < clip.top ||
                rect.bottom > clip.bottom,
            )
          )
            clipped.push({
              left: rect.left,
              top: rect.top,
              right: rect.right,
              bottom: rect.bottom,
            });
        }
      }
      text = walker.nextNode();
    }
    return {
      width: element.clientWidth,
      height: element.clientHeight,
      scrollWidth: element.scrollWidth,
      scrollHeight: element.scrollHeight,
      lineCount,
      clipped,
      observations,
    };
  });
  expect(geometry.width).toBeGreaterThan(0);
  expect(geometry.height).toBeGreaterThan(0);
  expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.width);
  expect(geometry.scrollHeight).toBeLessThanOrEqual(geometry.height);
  expect(geometry.lineCount).toBeGreaterThan(0);
  expect(geometry.clipped, JSON.stringify(geometry.observations)).toEqual([]);
}

// Keep the cross-month pair together. Splitting the desktop tooltip journey
// leaves time for each owned case to verify its final native calendar effects.
const crossRouteCases = [
  {
    width: 1280,
    name: "first-and-makeup",
    dates: ["2026-04-08", "2026-05-12"],
  },
  { width: 1280, name: "cross-month", dates: ["2026-04-29", "2026-05-01"] },
  { width: 390, name: "all-dates", dates: meetings.map(({ date }) => date) },
];

for (const locale of ["en-us", "zh-cn"] as const) {
  for (const { width, name, dates } of crossRouteCases) {
    const checkedMeetings = meetings.filter(({ date }) => dates.includes(date));
    test(`calendar.teaching-week-cross-route ${locale} ${width} ${name}`, {
      tag: "@Calendar/Web",
    }, async ({ page, calendar: fixture, calendarDb, calendarRun }) => {
      // Arrange before the unchanged workflow/effects snapshot. The original
      // fixture's April 29/week 8 meeting is deliberately not recreated.
      await calendarDb((db) =>
        db.schedule.createMany({
          data: meetings
            .filter((meeting) => meeting.date !== fixture.date)
            .map((meeting) => ({
              sectionId: fixture.section.id,
              scheduleGroupId: fixture.group.id,
              date: new Date(`${meeting.date}T00:00:00Z`),
              weekday: meeting.weekday,
              weekIndex: meeting.week,
              startTime: 900,
              endTime: 1000,
              startUnit: 1,
              endUnit: 2,
              periods: 2,
              customPlace: meeting.place,
            })),
        }),
      );
      await calendarRun(
        async () => {
          await page.setViewportSize({ width, height: 900 });
          await page.context().clearCookies();
          await page
            .context()
            .addCookies([
              { name: "NEXT_LOCALE", value: locale, url: fixture.origin },
            ]);
          await gotoAndWaitForReady(
            page,
            `/catalog/sections/${fixture.section.jwId}/schedule`,
          );
          const table = page.getByTestId("section-calendar-table");
          for (const meeting of checkedMeetings) {
            const row = table
              .getByRole("row")
              .filter({
                has: page.getByText(meeting.date, { exact: true }),
              })
              .filter({ hasText: meeting.place });
            await expect(row).toHaveCount(1);
            const week =
              meeting.date === "2026-05-01"
                ? row.locator("xpath=preceding-sibling::tr[1]/td[1]")
                : row.getByRole("cell").first();
            const date = row.getByText(meeting.date, { exact: true });
            const time = row.getByText("09:00-10:00", { exact: true });
            const place = row.getByRole("cell").last();
            await expect(week).toHaveText(String(meeting.week));
            if (meeting.date === "2026-05-01")
              await expect(week).toHaveAttribute("rowspan", "2");
            await expect(date).toBeVisible();
            await expect(time).toBeVisible();
            await expect(place).toHaveText(meeting.place);
            for (const field of [week, date, time, place]) {
              await field.scrollIntoViewIfNeeded();
              await expectUnclipped(field);
            }
          }

          await page
            .context()
            .addCookies([
              await fixture.createSignedSessionCookie(fixture.users[0].id),
            ]);
          const title =
            locale === "en-us" ? fixture.course.nameEn : fixture.course.nameCn;
          if (!title)
            throw new Error("Calendar fixture needs both course titles");
          for (const meeting of checkedMeetings) {
            await gotoAndWaitForReady(page, academicUrl(fixture, meeting.date));
            const selected = page.locator(`[data-date="${meeting.date}"]`);
            await expect(selected).toHaveAttribute("aria-pressed", "true");
            const course = page.locator(
              `#agenda-${meeting.date} a[href="/catalog/sections/${fixture.section.jwId}/schedule"]`,
            );
            await expect(course).toHaveCount(1);
            for (const field of [title, "09:00", "10:00", meeting.place])
              await expect(course).toContainText(field);
            await course.scrollIntoViewIfNeeded();
            await expectUnclipped(course);
          }
        },
        { accountIndex: 0, calendarTokenCreated: true },
      );
    });
  }

  for (const kind of [
    "nonpositive-stored-week",
    "conflicting-stored-weeks",
  ] as const) {
    test(`calendar.teaching-week-generic ${kind} ${locale}`, {
      tag: "@Calendar/Web",
    }, async ({ page, calendar: fixture, calendarDb, calendarRun }) => {
      // Schedule.weekIndex is a non-null Int. This real-DB case covers invalid
      // zero, not null/undefined; those branches remain covered by pure units.
      const rows =
        kind === "nonpositive-stored-week"
          ? [{ date: "2026-06-02", weekday: 2, week: 0 }]
          : [
              { date: "2026-05-19", weekday: 2, week: 5 },
              { date: "2026-05-20", weekday: 3, week: 6 },
            ];
      await calendarDb((db) =>
        db.schedule.createMany({
          data: rows.map((row) => ({
            sectionId: fixture.section.id,
            scheduleGroupId: fixture.group.id,
            date: new Date(`${row.date}T00:00:00Z`),
            weekday: row.weekday,
            weekIndex: row.week,
            startTime: 1100,
            endTime: 1200,
            startUnit: 3,
            endUnit: 4,
            periods: 2,
            customPlace: "Generic teaching room",
          })),
        }),
      );
      await calendarRun(
        async () => {
          await page.setViewportSize({ width: 1280, height: 900 });
          await page.context().clearCookies();
          await page
            .context()
            .addCookies([
              await fixture.createSignedSessionCookie(fixture.users[0].id),
              { name: "NEXT_LOCALE", value: locale, url: fixture.origin },
            ]);
          for (const meeting of rows) {
            await gotoAndWaitForReady(page, academicUrl(fixture, meeting.date));
            const course = page.locator(
              `#agenda-${meeting.date} a[href="/catalog/sections/${fixture.section.jwId}/schedule"]`,
            );
            await expect(course).toHaveCount(1);
            for (const field of ["11:00", "12:00", "Generic teaching room"])
              await expect(course).toContainText(field);
          }
        },
        { accountIndex: 0, calendarTokenCreated: true },
      );
    });
  }
}
