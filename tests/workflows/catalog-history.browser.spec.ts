import { expect, test } from "@playwright/test";
import { Client } from "pg";
import {
  paginatedSectionHistoryResponseSchema,
  paginatedSectionResponseSchema,
} from "@/lib/api/schemas/response-schemas";

test.use({ locale: "en-US" });

const pageSize = 20;

async function prepareHistory(db: Client) {
  const marker = crypto.randomUUID().slice(0, 7);
  const courseJwId = Number.parseInt(marker, 16) + 100_000_000;
  const olderTermJwId = courseJwId + 2;
  const newerTermJwId = courseJwId + 1;
  const termJwIds = [olderTermJwId, newerTermJwId];
  const courseName = `Section History ${marker}`;
  const sectionCode = `HIST${marker.toUpperCase()}.01`;
  const retiredJwIds = Array.from(
    { length: 3 },
    (_, index) => courseJwId + 10 + index,
  );
  const activeJwIds = Array.from(
    { length: pageSize },
    (_, index) => courseJwId + 20 + index,
  );

  await db.query("BEGIN");
  try {
    const course = await db.query<{ id: number }>(
      'INSERT INTO "Course" ("jwId", code, "nameCn", "nameEn") VALUES ($1, $2, $3, $4) RETURNING id',
      [
        courseJwId,
        `HIST${marker.toUpperCase()}`,
        `教学班历史 ${marker}`,
        courseName,
      ],
    );
    const teacher = await db.query<{ id: number }>(
      'INSERT INTO "Teacher" ("jwId", "nameCn", "nameEn") VALUES ($1, $2, $3) RETURNING id',
      [courseJwId, `历史课教师 ${marker}`, `History Teacher ${marker}`],
    );
    const courseId = course.rows[0].id;
    const teacherId = teacher.rows[0].id;
    await db.query(
      `INSERT INTO "Semester" ("jwId", "nameCn", code, "startDate")
       VALUES ($1, '2006年秋季学期', $3, DATE '2006-09-01'),
              ($2, '2009年秋季学期', $4, DATE '2009-09-01')`,
      [...termJwIds, `2006-${marker}`, `2009-${marker}`],
    );
    // Insert the older term first and use the same code to exercise section ties.
    await db.query(
      `INSERT INTO "Section" ("jwId", code, "courseId", "semesterId", "retiredAt")
       SELECT offering."jwId", $1, $2, semester.id,
              CASE WHEN offering."termJwId" = $3 THEN TIMESTAMP '2026-01-01' END
       FROM unnest($4::int[], $5::int[]) AS offering("jwId", "termJwId")
       JOIN "Semester" AS semester ON semester."jwId" = offering."termJwId"`,
      [
        sectionCode,
        courseId,
        olderTermJwId,
        [...retiredJwIds, ...activeJwIds],
        [
          ...retiredJwIds.map(() => olderTermJwId),
          ...activeJwIds.map(() => newerTermJwId),
        ],
      ],
    );
    await db.query(
      'INSERT INTO "_SectionTeachers" ("A", "B") SELECT id, $2 FROM "Section" WHERE "courseId" = $1',
      [courseId, teacherId],
    );
    await db.query("COMMIT");
    return {
      activeJwIds,
      retiredJwIds,
      courseId,
      courseJwId,
      courseName,
      teacherId,
      termJwIds,
    };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

test("course and teacher histories keep every offering in order across pages", async ({
  page,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  let fixture: Awaited<ReturnType<typeof prepareHistory>> | undefined;
  try {
    fixture = await prepareHistory(db);
    const { activeJwIds, retiredJwIds, courseJwId, courseName, teacherId } =
      fixture;
    const href = (jwId: number) => `/catalog/sections/${jwId}`;
    for (const history of [
      `/catalog/courses/${courseJwId}/sections`,
      `/catalog/teachers/${teacherId}/sections`,
    ]) {
      await test.step(`Browse ${history}`, async () => {
        const response = await page.goto(history);
        expect(response?.status()).toBe(200);
        const section = page.locator("#sections");
        const links = section.locator('a[href^="/catalog/sections/"]:visible');
        const visibleHrefs = () =>
          links.evaluateAll((anchors) =>
            anchors.map((anchor) => anchor.getAttribute("href")),
          );
        await expect.poll(visibleHrefs).toEqual(activeJwIds.map(href));

        const nextPage = `${history}?sectionsPage=2`;
        const more = section.locator('[data-slot="endless-scroll"]');
        await expect(more.getByRole("link")).toHaveAttribute("href", nextPage);
        await more.scrollIntoViewIfNeeded();
        await expect
          .poll(visibleHrefs)
          .toEqual([...activeJwIds, ...retiredJwIds].map(href));
        await expect(more).toHaveCount(0);
        await expect(page).toHaveURL(history);

        const direct = await page.goto(nextPage);
        expect(direct?.status()).toBe(200);
        await expect.poll(visibleHrefs).toEqual(retiredJwIds.map(href));
        const reloaded = await page.reload();
        expect(reloaded?.status()).toBe(200);
        expect(reloaded?.headers()["cache-control"]).toContain("no-store");
        await expect(page).toHaveURL(nextPage);
        await expect.poll(visibleHrefs).toEqual(retiredJwIds.map(href));
        const canonical = page.locator('link[rel="canonical"]');
        await expect(canonical).toHaveAttribute(
          "href",
          new RegExp(`${history}$`),
        );

        const retiredHref = href(retiredJwIds[0]);
        await section.locator(`a[href="${retiredHref}"]:visible`).click();
        await expect(page).toHaveURL(retiredHref);
        await expect(page.getByRole("heading", { level: 1 })).toContainText(
          courseName,
        );
      });

      for (const [pageNumber, jwIds] of [
        [1, activeJwIds],
        [2, retiredJwIds],
      ] as const) {
        const response = await request.get(`/api${history}`, {
          params: { locale: "en-us", page: pageNumber, pageSize },
        });
        await expect(response).toBeOK();
        const data = paginatedSectionHistoryResponseSchema.parse(
          await response.json(),
        );
        expect(data.pagination).toEqual({
          page: pageNumber,
          pageSize,
          total: activeJwIds.length + retiredJwIds.length,
          totalPages: 2,
        });
        expect(
          data.data.map((row) => [row.jwId, row.retiredAt !== null]),
        ).toEqual(jwIds.map((id) => [id, pageNumber === 2]));
      }
    }

    const discovery = await request.get("/api/catalog/sections", {
      params: { courseJwId, locale: "en-us", pageSize: 25 },
    });
    await expect(discovery).toBeOK();
    const result = paginatedSectionResponseSchema.parse(await discovery.json());
    expect(result.pagination.total).toBe(activeJwIds.length);
    expect(result.data.map((row) => row.jwId).sort((a, b) => a - b)).toEqual(
      activeJwIds,
    );
  } finally {
    try {
      if (fixture) {
        await db.query('DELETE FROM "Section" WHERE "courseId" = $1', [
          fixture.courseId,
        ]);
        await db.query('DELETE FROM "Course" WHERE id = $1', [
          fixture.courseId,
        ]);
        await db.query('DELETE FROM "Teacher" WHERE id = $1', [
          fixture.teacherId,
        ]);
        await db.query('DELETE FROM "Semester" WHERE "jwId" = ANY($1::int[])', [
          fixture.termJwIds,
        ]);
      }
    } finally {
      await db.end();
    }
  }
});
