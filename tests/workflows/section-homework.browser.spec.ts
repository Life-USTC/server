import { expect, test } from "@playwright/test";
import {
  addCampusDays,
  campusWeekStartKey,
  formatCampusDate,
  requireCampusDateKeyForValue,
} from "@/lib/time/campus-date";

test.use({ locale: "zh-CN", timezoneId: "America/Los_Angeles" });

test("browse a teaching section's homework by campus deadline", async ({
  page,
  request,
}, testInfo) => {
  const jwId = 9902005;
  const { id: sectionId } = await (
    await request.get(`/api/catalog/sections/${jwId}`)
  ).json();
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();

  const nextWeek = addCampusDays(
    campusWeekStartKey(requireCampusDateKeyForValue(new Date())),
    7,
  );
  const firstDay = addCampusDays(nextWeek, 2);
  const secondDay = addCampusDays(nextWeek, 3);
  const laterWeek = addCampusDays(nextWeek, 7);
  const key = crypto.randomUUID();
  const first = `Late evening ${key}`;
  const second = `After midnight ${key}`;
  const later = `Following week ${key}`;
  const undated = `No deadline ${key}`;
  const created: string[] = [];
  const labels = (date: string, count: number) =>
    `${formatCampusDate(date, "", "zh-cn", { dateStyle: "full" })}，${count} 项作业截止`;

  try {
    for (const [title, dueAt] of [
      [first, `${firstDay}T23:30:00+08:00`],
      [second, `${secondDay}T00:30:00+08:00`],
      [later, `${laterWeek}T18:00:00+08:00`],
      [undated, null],
    ]) {
      const response = await request.post("/api/community/section-homeworks", {
        data: { sectionId, title, submissionDueAt: dueAt },
      });
      await expect(response).toBeOK();
      created.push((await response.json()).id);
    }

    await page.goto(`/catalog/sections/${jwId}`);
    const agenda = page.getByRole("link", {
      name: `23:30 作业 · ${first}`,
      exact: true,
    });
    await expect(agenda).toHaveAttribute(
      "href",
      `/catalog/sections/${jwId}/homework?homeworkId=${created[0]}`,
    );
    await expect(agenda.locator("xpath=ancestor::ol")).toHaveAttribute(
      "data-agenda-view",
      "timeline",
    );

    if (testInfo.project.name === "mobile") {
      const navigation = page.getByRole("navigation", { name: "教学班" });
      const introduction = navigation.getByRole("link", { name: "简介" });
      const schedule = navigation.getByRole("link", { name: "日程" });
      const homeworkLink = navigation.getByRole("link", { name: "作业" });
      await expect(introduction).toHaveAttribute("aria-current", "page");
      await schedule.click();
      await expect(schedule).toHaveAttribute("aria-current", "page");
      await homeworkLink.click();
      await expect(homeworkLink).toHaveAttribute("aria-current", "page");
    } else {
      await page.goto(`/catalog/sections/${jwId}/homework`);
    }
    await expect(page.getByRole("heading", { name: "班级作业" })).toBeVisible();
    const strip = page.getByRole("region", { name: "作业截止日期" });
    const all = strip.getByRole("button", { name: "全部作业" });
    const date = (key: string, count: number) =>
      strip.getByRole("button", { name: labels(key, count), exact: true });
    const homework = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await expect(all).toHaveAttribute("aria-pressed", "true");
    await expect(homework(undated)).toBeVisible();
    await expect(
      strip.getByRole("button", { name: /项作业截止$/ }),
    ).toHaveCount(7);

    await date(firstDay, 1).press("Enter");
    await expect(date(firstDay, 1)).toHaveAttribute("aria-pressed", "true");
    await expect(homework(first)).toBeVisible();
    await expect(homework(second)).toHaveCount(0);
    await expect(homework(undated)).toHaveCount(0);

    await date(secondDay, 1).click();
    await expect(homework(second)).toBeVisible();
    await homework(second).click();
    await expect(page.getByRole("dialog", { name: second })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: second })).toHaveCount(0);

    await date(nextWeek, 0).click();
    await expect(
      page.getByText("当天没有作业截止。", { exact: true }),
    ).toBeVisible();
    await strip.getByRole("button", { name: "下一周" }).click();
    await date(laterWeek, 1).click();
    await expect(homework(later)).toBeVisible();
    await all.click();
    await expect(homework(undated)).toBeVisible();
    await expect(homework(first)).toBeVisible();
  } finally {
    for (const id of created) {
      await expect(
        await request.delete(`/api/community/section-homeworks/${id}`),
      ).toBeOK();
    }
  }
});
