import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "en-US", timezoneId: "America/Los_Angeles" });

test("outside the selected semester the agenda keeps only published exam times", async ({
  page,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();

  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    // February begins on Sunday, so the overnight exam crosses a range read.
    const { rows } = await db.query<{ id: number }>(`
      INSERT INTO "Exam" ("jwId", "sectionId", "examDate", "startTime", "endTime")
      VALUES (9904871, 1, '2032-01-31', NULL, NULL),
             (9904872, 2, '2032-01-31', 830, NULL),
             (9904873, 3, '2032-01-31', NULL, 1300),
             (9904874, 4, '2032-01-31', 0, 0),
             (9904875, 1, '2032-01-31', 2300, 100),
             (9904876, 2, '2032-02-01', NULL, 0),
             (9904877, 3, '2032-01-31', 2100, 0)
      RETURNING id
    `);
    try {
      await db.query(`
        INSERT INTO "ExamRoom" ("examId", room, count)
        SELECT id, '3A-101', 34 FROM "Exam" WHERE "jwId" = 9904875
      `);
      await page.goto(
        "/workspace/calendar?calendarSemester=1&calendarView=day&calendarDay=2032-01-31",
      );
      const agenda = page.getByRole("region", { name: "Jan 31", exact: true });
      const exams = agenda.getByRole("link");
      await expect(exams).toHaveCount(6);
      await expect(exams.first()).toHaveAccessibleName(
        /00:00.*00:00.*Environmental Microbiology/,
      );
      await expect(
        exams
          .filter({ hasText: "Advanced Linear Algebra" })
          .getByLabel("…–13:00"),
      ).toBeVisible();
      await expect(
        exams
          .filter({ hasText: "Cryptographic Engineering" })
          .getByLabel("08:30–…"),
      ).toBeVisible();
      await expect(exams.filter({ hasText: "Time TBD" })).toContainText(
        "Introduction to Astrophysics",
      );
      await expect(
        exams.filter({ hasText: "3A-101" }).getByLabel("23:00–01:00 (+1)"),
      ).toBeVisible();

      await page
        .getByRole("button", { name: /Jan 31 Saturday/ })
        .press("ArrowRight");
      const february = page.getByRole("region", { name: "Feb 1", exact: true });
      await expect(february.getByRole("link")).toHaveCount(2);
      await expect(
        february.getByRole("link").first().getByLabel("23:00 (−1)–01:00"),
      ).toBeVisible();
      await expect(february.getByLabel("…–00:00")).toBeVisible();
      const overnight = february.getByRole("link", {
        name: /Exam.*Introduction to Astrophysics.*3A-101/,
      });
      await expect(overnight).toHaveAttribute("href", "/workspace/exams");
      await overnight.click();
      await expect(page).toHaveURL(/\/workspace\/exams$/);
      await page.goBack();
      await expect(overnight).toBeVisible();
    } finally {
      await db.query('DELETE FROM "Exam" WHERE id = ANY($1::int[])', [
        rows.map(({ id }) => id),
      ]);
    }
  } finally {
    await db.end();
  }
});
