import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "en-US", timezoneId: "America/Los_Angeles" });

test("browse the unlisted campus exam calendar across sections and months", async ({
  page,
  isMobile,
  baseURL,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString || !baseURL)
    throw new Error("Missing workflow environment");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const { rows } = await db.query<{ id: number }>(`
      INSERT INTO "Section" ("jwId", code, "courseId", "semesterId")
      VALUES (9902881, 'ASTRON1501.02', 1, 1) RETURNING id
    `);
    try {
      await db.query(
        `
        INSERT INTO "Exam" ("jwId", "sectionId", "examType", "examDate", "startTime", "endTime")
        VALUES (9904881, 1, 2, '2032-01-31', 900, 1100),
               (9904882, $1, 2, '2032-01-31', 900, 1100),
               (9904883, 1, 2, '2032-01-31', 1400, NULL),
               (9904884, 3, 1, '2032-01-31', 2100, 0),
               (9904885, 4, 1, '2032-01-31', 2300, 100),
               (9904886, 5, 1, '2032-01-31', NULL, NULL),
               (9904887, 6, 1, '2032-01-31', 800, 900),
               (9904888, 2, 2, '2032-02-01', 0, 0)
      `,
        [rows[0].id],
      );

      const path = "/catalog/exams";
      const main = page.getByRole("main");
      const response = await page.goto(`${path}?date=2032-01-31`);
      expect(response?.status()).toBe(200);
      expect(response?.headers()["x-robots-tag"]).toBeUndefined();
      await expect(
        main.getByRole("heading", { name: "Campus exam calendar" }),
      ).toBeVisible();
      const january = main.getByRole("region", {
        name: "Saturday, Jan 31 · 5 exams",
      });
      const entries = january.getByRole("listitem");
      await expect(entries).toHaveCount(5);
      await expect(entries.first()).toContainText(
        "Introduction to Astrophysics",
      );
      await expect(entries.first()).toContainText("Final · 2 sections");
      await expect(entries.first().getByLabel("09:00–11:00")).toBeVisible();
      await expect(entries.nth(1).getByLabel("14:00–…")).toBeVisible();
      await expect(entries.nth(3).getByLabel("23:00–01:00 (+1)")).toBeVisible();
      await expect(entries.last()).toContainText("Time TBD");
      await expect(entries.last()).toContainText("Fall 2025");
      await expect(entries.first()).toContainText("Spring 2026");
      const last = main.getByRole("button", { name: /Jan 31 · 5 exams/ });
      await expect(last).toHaveAttribute("aria-pressed", "true");
      await expect(
        last.getByText(isMobile ? "5" : "+3", { exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);

      await page.context().setOffline(true);
      try {
        await main
          .getByRole("button", { name: "Friday, Jan 30 · 0 exams" })
          .click();
        await expect(
          main.getByText("No exams published for this day"),
        ).toBeVisible();
        await last.click();
        await expect(january).toBeVisible();
      } finally {
        await page.context().setOffline(false);
      }
      await last.press("ArrowRight");
      await expect(page).toHaveURL(`${path}?date=2032-02-01`);
      await expect(main.getByRole("button", { pressed: true })).toBeFocused();
      const february = main.getByRole("region", {
        name: "Sunday, Feb 1 · 2 exams",
      });
      await expect(
        february.getByRole("listitem").first().getByLabel("23:00 (−1)–01:00"),
      ).toBeVisible();
      await expect(february.getByLabel("00:00–00:00")).toBeVisible();
      await main.getByRole("link", { name: "Next month" }).click();
      await expect(
        main.getByText("No exams published for this month"),
      ).toBeVisible();
      await main.getByRole("link", { name: "Previous month" }).click();
      await expect(february).toBeVisible();
      await main.getByRole("link", { name: "Today" }).click();
      await expect(main.getByRole("button", { pressed: true })).toHaveAttribute(
        "aria-current",
        "date",
      );

      await expect(
        await page.request.post("/api/auth/sign-in/email", {
          data: {
            email: "dev-user@debug.local",
            password: "dev-debug-password",
          },
        }),
      ).toBeOK();
      await page
        .context()
        .addCookies([{ name: "NEXT_LOCALE", value: "zh-cn", url: baseURL }]);
      await page.goto(`${path}?date=2032-01-30`);
      await main.getByRole("button", { name: /1月31日.*5 场考试/ }).click();
      await page.reload();
      const day = main.getByRole("region", { name: /1月31日.*5 场考试/ });
      await expect(day.getByRole("listitem")).toHaveCount(5);
      await expect(day.getByText("天体物理概观")).toHaveCount(2);
      await expect(day).toContainText("期末考试 · 2 个班级");
      await expect(day).toContainText("时间待定");
      await page.goto("/campus");
      await expect(page.locator(`a[href^="${path}"]`)).toHaveCount(0);
      const sitemap = await page.request.get("/sitemap.xml");
      await expect(sitemap).toBeOK();
      expect(await sitemap.text()).not.toContain(path);
    } finally {
      await db.query(
        'DELETE FROM "Exam" WHERE "jwId" BETWEEN 9904881 AND 9904888',
      );
      await db.query('DELETE FROM "Section" WHERE id = $1', [rows[0].id]);
    }
  } finally {
    await db.end();
  }
});

test("open on the Shanghai date and handle malformed or boundary month links", async ({
  page,
}) => {
  const path = "/catalog/exams";
  const selected = page
    .getByRole("main")
    .getByRole("button", { pressed: true });
  const shanghaiDate = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
  });
  for (const url of [path, `${path}?date=2032-02-31`]) {
    const before = shanghaiDate.format();
    const response = await page.goto(url);
    expect(response?.headers()["x-robots-tag"]).toBeUndefined();
    await expect(
      page.locator('meta[name="robots" i][content*="noindex" i]'),
    ).toHaveCount(0);
    await expect(selected).toHaveAttribute("aria-current", "date");
    const day = await selected.getAttribute("data-date");
    expect([before, shanghaiDate.format()]).toContain(day);
  }
  // The first grid week starts in year 0099, outside the campus date parser's range.
  const response = await page.goto(`${path}?date=0100-01-01`);
  expect(response?.status()).toBe(200);
  await expect(selected).toHaveAttribute("data-date", "0100-01-01");
});
