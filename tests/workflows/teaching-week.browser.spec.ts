import { randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

const meetings = [
  {
    date: "2026-04-08",
    week: 1,
    place: "First classroom",
    start: "09:00",
    end: "10:00",
  },
  {
    date: "2026-04-29",
    week: 8,
    place: "North workshop",
    start: "09:00",
    end: "10:00",
  },
  {
    date: "2026-05-01",
    week: 8,
    place: "South workshop",
    start: "09:00",
    end: "10:00",
  },
  {
    date: "2026-05-12",
    week: 4,
    place: "Makeup classroom",
    start: "14:00",
    end: "15:35",
  },
  {
    date: "2026-05-19",
    week: 5,
    place: "East workshop",
    start: "11:00",
    end: "12:00",
  },
  {
    date: "2026-05-20",
    week: 6,
    place: "West workshop",
    start: "11:00",
    end: "12:00",
  },
  {
    date: "2026-06-02",
    week: 0,
    place: "Shared classroom",
    start: "11:00",
    end: "12:00",
  },
];

test("show stored teaching weeks in the section and open lectures on their published dates", async ({
  baseURL,
  isMobile,
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  if (!baseURL) throw new Error("Missing isolated workflow server URL");
  const jwId = randomInt(50_000_000, 60_000_000);
  const sectionPath = `/catalog/sections/${jwId}#schedule`;
  const db = new Client({ connectionString });
  await db.connect();
  let sectionId: number | undefined;
  try {
    const section = await db.query<{ id: number }>(
      `INSERT INTO "Section" ("jwId", code, "courseId", "semesterId")
       VALUES ($1, $2, 3, 1) RETURNING id`,
      [jwId, `WEEK.${jwId}`],
    );
    sectionId = section.rows[0].id;
    const group = await db.query<{ id: number }>(
      `INSERT INTO "ScheduleGroup" ("jwId", no, "limitCount", "stdCount", "actualPeriods", "isDefault", "sectionId")
       VALUES ($1, 1, 30, 1, 14, true, $2) RETURNING id`,
      [jwId, sectionId],
    );
    for (const { date, week, place, start, end } of meetings) {
      await db.query(
        `INSERT INTO "Schedule" (periods, date, weekday, "startTime", "endTime", "weekIndex", "startUnit", "endUnit", "sectionId", "scheduleGroupId", "customPlace")
         VALUES (2, $1::date, EXTRACT(ISODOW FROM $1::date), replace($6, ':', '')::int, replace($7, ':', '')::int, $2, 1, 2, $3, $4, $5)`,
        [date, week, sectionId, group.rows[0].id, place, start, end],
      );
    }
    const subscription = await db.query(
      `INSERT INTO "UserSectionSubscription" ("userId", "sectionId")
       SELECT id, $1 FROM "User" WHERE email = 'dev-user@debug.local'`,
      [sectionId],
    );
    expect(subscription.rowCount).toBe(1);

    const locale = isMobile ? "zh-cn" : "en-us";
    await page
      .context()
      .addCookies([{ name: "NEXT_LOCALE", value: locale, url: baseURL }]);
    await page.goto(sectionPath);
    const table = page.getByRole("table", {
      name: isMobile ? "课次" : "Lecture",
    });
    await expect(
      table.getByRole("columnheader", { name: isMobile ? "周次" : "Week" }),
    ).toBeVisible();
    const lecture = (place: string) =>
      table.getByRole("row").filter({ hasText: place });
    for (const { date, place, start, end } of meetings) {
      await expect(lecture(place)).toContainText(date);
      await expect(lecture(place)).toContainText(`${start}–${end}`);
    }
    await expect(
      lecture("First classroom").getByRole("cell").first(),
    ).toHaveText("1");
    const sharedWeek = lecture("North workshop").getByRole("cell", {
      name: "8",
      exact: true,
    });
    await expect(sharedWeek).toHaveAttribute("rowspan", "2");
    await expect(
      lecture("South workshop").getByRole("cell", { name: "8", exact: true }),
    ).toHaveCount(0);
    await expect(
      lecture("Makeup classroom").getByRole("cell").first(),
    ).toHaveText("4");
    await expect(lecture("East workshop").getByRole("cell").first()).toHaveText(
      "5",
    );
    await expect(lecture("West workshop").getByRole("cell").first()).toHaveText(
      "6",
    );

    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: { email: "dev-user@debug.local", password: "dev-debug-password" },
      }),
    ).toBeOK();
    await page.goto(
      "/workspace/calendar?calendarSemester=1&calendarView=week&calendarWeek=2026-04-29",
    );
    const day = (date: string) =>
      page.getByRole("button").and(page.locator(`[data-date="${date}"]`));
    await expect(day("2026-04-26")).toHaveAttribute("aria-pressed", "true");
    const agenda = (date: string) =>
      page.getByRole("region").and(page.locator(`#agenda-${date}`));
    const nextMonth = page.getByRole("button", {
      name: isMobile ? "下个月" : "Next month",
    });
    for (const { date, place, start, end } of meetings) {
      if (date === "2026-05-01" || date === "2026-06-02")
        await nextMonth.click();
      await day(date).click();
      await expect(day(date)).toHaveAttribute("aria-pressed", "true");
      await expect(page).toHaveURL(
        (url) =>
          url.searchParams.get("calendarDay") === date &&
          url.searchParams.get("calendarSemester") === "1",
      );
      const event = agenda(date)
        .getByRole("link", {
          name: isMobile ? /环境微生物学/ : /Environmental Microbiology/,
        })
        .filter({ hasText: place });
      await expect(event).toHaveAttribute("href", sectionPath);
      await expect(event.getByText(start, { exact: true })).toBeVisible();
      await expect(event.getByText(end, { exact: true })).toBeVisible();
    }
    await agenda("2026-06-02")
      .getByRole("link", { name: /Shared classroom/ })
      .click();
    await expect(page).toHaveURL(new URL(sectionPath, baseURL).href);
    await expect(lecture("Shared classroom")).toContainText("2026-06-02");
  } finally {
    try {
      if (sectionId !== undefined) {
        await db.query('DELETE FROM "Schedule" WHERE "sectionId" = $1', [
          sectionId,
        ]);
        await db.query('DELETE FROM "ScheduleGroup" WHERE "sectionId" = $1', [
          sectionId,
        ]);
        await db.query('DELETE FROM "Section" WHERE id = $1', [sectionId]);
      }
    } finally {
      await db.end();
    }
  }
});
