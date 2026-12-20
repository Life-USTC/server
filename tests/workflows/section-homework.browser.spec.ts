import { expect, test } from "@playwright/test";
import {
  addCampusDays,
  campusWeekStartKey,
  requireCampusDateKeyForValue,
} from "@/lib/time/campus-date";

test.use({ locale: "zh-CN", timezoneId: "America/Los_Angeles" });

test("section navigation scrolls between the timeline and the full homework list", async ({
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
  const sameDay = `Same day ${key}`;
  const second = `After midnight ${key}`;
  const later = `Following week ${key}`;
  const undated = `No deadline ${key}`;
  const detailOnly = `Full requirements end ${key}`;
  const description = `## Submission requirements\n\n- Compare the **filtered images**.\n- Read the [rubric](https://guide.fixture.invalid/) and save \`report.pdf\`.\n- ${"Explain your observations. ".repeat(12)}\n\n${detailOnly}`;
  const created: string[] = [];
  try {
    for (const [title, dueAt] of [
      [first, `${firstDay}T23:30:00+08:00`],
      [sameDay, `${firstDay}T18:00:00+08:00`],
      [second, `${secondDay}T00:30:00+08:00`],
      [later, `${laterWeek}T18:00:00+08:00`],
      [undated, null],
    ]) {
      const response = await request.post("/api/community/section-homeworks", {
        data: {
          sectionId,
          title,
          submissionDueAt: dueAt,
          ...(title === first ? { description } : {}),
        },
      });
      await expect(response).toBeOK();
      created.push((await response.json()).id);
    }

    await page.goto(`/catalog/sections/${jwId}`);
    const region = page.getByRole("region", { name: "课程安排" });
    const homeworkTable = page.getByRole("region", { name: "班级作业" });
    const timeline = region.getByRole("region", {
      name: "时间线",
      exact: true,
    });
    const assignment = (name: string) =>
      homeworkTable.getByRole("button", { name, exact: true });
    const previewButton = (name: string) =>
      timeline.getByRole("button", { name, exact: true });
    const links =
      testInfo.project.name === "mobile"
        ? page.getByRole("navigation", { name: "教学班" })
        : page.locator('[data-shell-navigation="desktop"]');
    await expect(
      links.getByRole("link", { name: "考试", exact: true }),
    ).toHaveAttribute("href", `/catalog/sections/${jwId}#exams`);
    await expect(
      links.getByRole("link", { name: "简介", exact: true }),
    ).toHaveCount(0);
    await expect(previewButton(undated)).toBeVisible();
    await expect(assignment(undated)).toBeVisible();
    await links.getByRole("link", { name: "日程", exact: true }).click();
    await expect(page).toHaveURL(
      new RegExp(`/catalog/sections/${jwId}#schedule$`),
    );
    await links.getByRole("link", { name: "作业", exact: true }).click();
    await expect(page).toHaveURL(
      new RegExp(`/catalog/sections/${jwId}#homework$`),
    );
    await expect(homeworkTable.getByRole("table")).toBeVisible();
    await expect(
      page.getByText("暂无上课安排。", { exact: true }),
    ).toBeVisible();
    await expect(
      homeworkTable.getByRole("region", { name: "作业截止日期" }),
    ).toHaveCount(0);
    await expect(
      homeworkTable.getByRole("button", { name: /项作业截止$/ }),
    ).toHaveCount(0);
    await expect(
      homeworkTable.getByRole("link", { name: "登录后创建" }),
    ).toBeVisible();
    for (const title of [first, sameDay, second, later, undated]) {
      await expect(assignment(title)).toBeVisible();
    }
    const row = (name: string) =>
      homeworkTable
        .getByRole("row")
        .filter({ has: page.getByRole("button", { name, exact: true }) });
    await expect(row(first)).toContainText("23:30");
    await expect(row(second)).toContainText("00:30");
    const listPreview = homeworkTable.locator("p:visible").filter({
      hasText:
        /^Submission requirements Compare the filtered images\. Read the rubric and save report\.pdf\./,
    });
    await expect(listPreview).toHaveText(/…$/);
    await expect(
      homeworkTable.getByRole("link", { name: "rubric", exact: true }),
    ).toHaveCount(0);
    await expect(homeworkTable.getByText(detailOnly)).toHaveCount(0);
    await expect(homeworkTable.getByRole("row")).toHaveCount(
      testInfo.project.name === "mobile" ? 7 : 6,
    );
    await links.getByRole("link", { name: "时间线", exact: true }).click();
    await expect(assignment(undated)).toBeVisible();
    const timelines = timeline.locator('[data-agenda-view="timeline"]');
    const firstDayTimeline = timelines.filter({
      has: page.getByRole("button", { name: first, exact: true }),
    });
    await expect(firstDayTimeline).toContainText("23:30");
    await expect(previewButton(first)).toContainText("作业｜");
    const preview = firstDayTimeline.getByText(
      /^Submission requirements Compare the filtered images\./,
    );
    await expect(preview).toBeVisible();
    await expect(preview).toHaveText(/…$/);
    await expect(region.getByText(detailOnly)).toHaveCount(0);
    await expect(
      firstDayTimeline.getByRole("button", { name: sameDay, exact: true }),
    ).toBeVisible();
    await expect(
      firstDayTimeline.locator("..").locator("time"),
    ).toHaveAttribute("datetime", firstDay);
    await expect(firstDayTimeline.locator("..").locator("time")).toHaveText(
      /^下周二/,
    );
    const secondDayTimeline = timelines.filter({
      has: page.getByRole("button", { name: second, exact: true }),
    });
    await expect(
      secondDayTimeline.locator("..").locator("time"),
    ).toHaveAttribute("datetime", secondDay);
    await previewButton(first).click();
    await expect(
      page.getByRole("dialog", { name: first }).getByText(detailOnly),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    await links.getByRole("link", { name: "作业", exact: true }).click();
    await expect(homeworkTable.getByRole("heading")).toBeInViewport();
    await expect(previewButton(first)).toBeVisible();
    await expect(homeworkTable.getByRole("table")).toBeVisible();
    await expect(assignment(first)).toBeVisible();
    await expect(assignment(undated)).toBeVisible();
    await assignment(second).click();
    await expect(page.getByRole("dialog", { name: second })).toBeVisible();
    await page.keyboard.press("Escape");
    await links.getByRole("link", { name: "时间线", exact: true }).click();
    await expect(timeline.getByRole("heading", { level: 2 })).toBeInViewport();
    await expect(homeworkTable.getByRole("table")).toBeVisible();

    await page.goto(
      `/catalog/sections/${jwId}/homework?homeworkId=${created[0]}`,
    );
    await expect(page.getByRole("dialog", { name: first })).toBeVisible();
    await expect(page.getByRole("dialog", { name: first })).toContainText(
      "作业｜",
    );

    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-user@debug.local",
          password: "dev-debug-password",
        },
      }),
    ).toBeOK();
    await expect(
      await page.request.post("/api/account/preferences", {
        data: { locale: "zh-cn" },
      }),
    ).toBeOK();
    await page.goto(`/catalog/sections/${jwId}?view=table#homework`);
    await expect(
      homeworkTable.getByRole("button", { name: "编辑记录" }),
    ).toBeVisible();
    await expect(
      homeworkTable.getByRole("button", { name: "新建" }),
    ).toBeVisible();
    await expect(
      row(first).getByRole("group", { name: "我的状态" }),
    ).toContainText("待处理");
    await expect(row(first).getByRole("button")).toHaveCount(1);
    await assignment(first).press("Enter");
    await expect(page.getByRole("dialog", { name: first })).toBeVisible();
    await page.keyboard.press("Escape");

    const nextSaturday = addCampusDays(nextWeek, 6);
    await page.goto(
      `/workspace/calendar?calendarView=day&calendarDay=${nextSaturday}`,
    );
    await expect(page.locator(`#agenda-${nextSaturday} time`)).toHaveText(
      /^下周六/,
    );
    await page.goto(
      `/workspace/calendar?calendarView=day&calendarDay=${laterWeek}`,
    );
    await expect(page.locator(`#agenda-${laterWeek} time`)).toHaveText(
      /^\d{4}年/,
    );
  } finally {
    for (const id of created) {
      await expect(
        await request.delete(`/api/community/section-homeworks/${id}`),
      ).toBeOK();
    }
  }
});

test.describe("English section navigation", () => {
  test.use({ locale: "en-US" });

  test("the homework anchor keeps the heading and action below the topbar", async ({
    page,
    isMobile,
  }) => {
    await page.setViewportSize({ width: isMobile ? 320 : 1100, height: 800 });
    const path = "/catalog/sections/9902001";
    await page.goto(path);
    await expect(
      page.locator("[data-detail-scroll-container]"),
    ).toHaveAttribute("aria-busy", "false");
    if (isMobile) {
      const title = page.getByRole("main").getByRole("heading", { level: 1 });
      const favorite = page.getByRole("button", {
        name: "Favorite class",
        exact: true,
      });
      const [heading, action] = await Promise.all([
        title.boundingBox(),
        favorite.boundingBox(),
      ]);
      if (!heading || !action) {
        throw new Error("Missing section title or favorite action");
      }
      expect(action.y).toBeGreaterThanOrEqual(heading.y + heading.height);
    }
    await page.locator(`a[href="${path}#homework"]:visible`).click();
    const homework = page.locator("#homework");
    await expect(homework.getByRole("table")).toBeVisible();
    await expect(
      homework.getByRole("link", { name: "Sign in to create" }),
    ).toBeInViewport({ ratio: 1 });
    const topbar = page.locator("[data-shell-topbar]");
    await expect
      .poll(async () => {
        const [bar, section] = await Promise.all([
          topbar.boundingBox(),
          homework.boundingBox(),
        ]);
        return Boolean(bar && section && section.y >= bar.y + bar.height);
      })
      .toBe(true);
    if (isMobile) {
      const examTable = page.locator("#exams table");
      expect(
        await examTable.evaluate(({ parentElement }) =>
          Boolean(
            parentElement &&
              parentElement.scrollWidth <= parentElement.clientWidth,
          ),
        ),
      ).toBe(true);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
      await page.locator("#comments").scrollIntoViewIfNeeded();
      const reading = page.locator("[data-detail-reading-stream]");
      for (const name of ["Sign in to contribute", "Log in to comment"]) {
        await expect(
          reading.getByRole("link", { name, exact: true }),
        ).toBeVisible();
      }
      await expect(
        reading.getByRole("button", { name: "Add to Calendar", exact: true }),
      ).toBeVisible();
      expect(
        await reading.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBe(0);
    }
  });
});

test("workspace homework switches views at every width", async ({ page }) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "zh-cn" },
    }),
  ).toBeOK();
  await page.goto("/workspace/homeworks");
  const view = page.getByRole("group", { name: "显示方式" });
  const cards = view.getByRole("button", { name: "卡片" });
  await expect(cards).toHaveAttribute("aria-pressed", "true");
  await expect(
    page
      .locator('[data-slot="workspace-collection-mobile"] [data-slot="item"]')
      .first(),
  ).toBeVisible();
  await view.getByRole("button", { name: "表格" }).click();
  await expect(
    page.locator('[data-slot="workspace-collection-desktop"] table'),
  ).toBeVisible();
  await cards.click();
  await expect(
    page.locator('[data-slot="workspace-collection-desktop"] table'),
  ).toHaveCount(0);
});

test("workspace homework offers exact detail links before personal completion is ready", async ({
  page,
  isMobile,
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
  const jwId = 9902004;
  const section = await page.request.get(`/api/catalog/sections/${jwId}`);
  await expect(section).toBeOK();
  const { id: sectionId } = await section.json();
  const workspacePath = "/workspace/homeworks";
  const title = `Startup lab report ${crypto.randomUUID()}`;
  const created = await page.request.post("/api/community/section-homeworks", {
    data: { sectionId, title },
  });
  await expect(created).toBeOK();
  const { id: homeworkId } = await created.json();
  try {
    const sectionPath = `/catalog/sections/${jwId}`;
    const detailPath = `${sectionPath}?homeworkId=${homeworkId}`;
    const card = page.locator(`[id="homework-${homeworkId}"]`);
    const titleLink = page.getByRole("link", { name: title, exact: true });
    const detailsLink = card.getByRole("link", { name: "View details" });
    const completeCard = card.getByRole("button", { name: "Mark as complete" });
    const dialog = page.getByRole("dialog", { name: title, exact: true });
    const modules = Promise.withResolvers<void>();
    const startupModule = "**/_app/immutable/entry/start.*.js";
    await page.route(
      startupModule,
      async (route) => {
        await modules.promise;
        await route.continue();
      },
      { times: 1 },
    );
    try {
      await Promise.all([
        page.waitForRequest(startupModule),
        page.goto(workspacePath, { waitUntil: "commit" }),
      ]);
      await expect(completeCard).toBeDisabled();
      await expect(titleLink).toHaveAttribute("href", detailPath);
      await expect(detailsLink).toHaveAttribute("href", detailPath);
      await Promise.all([
        page.waitForURL(detailPath, { waitUntil: "commit" }),
        detailsLink.click(),
      ]);
    } finally {
      modules.resolve();
    }
    await expect(dialog).toBeVisible();

    await page.goto(workspacePath);
    await expect(completeCard).toBeEnabled();
    const sectionDataRequests: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === `${sectionPath}/__data.json`) {
        sectionDataRequests.push(url.pathname);
      }
    });
    await detailsLink.click();
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(workspacePath);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(detailsLink).toBeFocused();

    if (!isMobile) {
      const [tab] = await Promise.all([
        page.context().waitForEvent("page"),
        titleLink.click({ modifiers: ["ControlOrMeta"] }),
      ]);
      try {
        await expect(tab).toHaveURL(detailPath);
        await expect(dialog).toHaveCount(0);
      } finally {
        await tab.close();
      }
    }
    await page
      .getByRole("group", { name: "Display mode" })
      .getByRole("button", { name: "Table", exact: true })
      .click();
    const row = page.getByRole("row").filter({ has: titleLink });
    const complete = row.getByRole("button", { name: "Mark as complete" });
    await expect(complete).toBeEnabled();
    await titleLink.press("Enter");
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(workspacePath);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(titleLink).toBeFocused();
    const [saved] = await Promise.all([
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname ===
            `/api/workspace/homeworks/${homeworkId}/completion` &&
          response.request().method() === "PUT",
      ),
      complete.click(),
    ]);
    expect(saved.ok()).toBe(true);
    expect(await saved.json()).toMatchObject({
      completed: true,
      completedAt: expect.any(String),
    });
    await expect(row).toHaveCount(0);
    expect(sectionDataRequests).toEqual([]);
  } finally {
    await expect(
      await page.request.delete(
        `/api/community/section-homeworks/${homeworkId}`,
      ),
    ).toBeOK();
  }
});

test("a homework discussion is available from the workspace and the section", async ({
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
  await page.goto("/workspace/homeworks");
  const task = page.getByRole("link", { name: "历史学期复盘作业" }).first();
  await expect(
    page
      .locator('[data-slot="item"]')
      .filter({ has: task })
      .getByRole("button", { name: "Mark as complete" }),
  ).toBeEnabled();
  const dialog = page.getByRole("dialog");
  const comments = dialog
    .getByRole("alert")
    .filter({ hasText: "Unable to load comments." });
  const preview = dialog
    .getByRole("alert")
    .filter({ hasText: "Couldn’t load the formatted preview." });
  await page.context().setOffline(true);
  try {
    await task.click();
    await expect(comments).toBeVisible();
    await expect(preview).toBeVisible();
  } finally {
    await page.context().setOffline(false);
  }
  await comments.getByRole("button", { name: "Retry" }).click();
  const submit = dialog.getByRole("button", {
    name: "Post comment",
    exact: true,
  });
  await expect(submit).toBeVisible();
  await expect(preview).toBeVisible();
  await preview.getByRole("button", { name: "Retry" }).click();
  await expect(preview).toHaveCount(0);
  await submit.click();
  const message = `Review question ${crypto.randomUUID()}`;
  await dialog
    .getByRole("textbox", { name: "Comment body" })
    .fill(`**${message}**`);
  await dialog.getByRole("tab", { name: "Preview" }).click();
  await expect(
    dialog.getByRole("strong").filter({ hasText: message }),
  ).toBeVisible();
  const posted = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api/community/comments",
  );
  await submit.click();
  const response = await posted;
  expect(response.ok()).toBe(true);
  const { id } = await response.json();
  try {
    await expect(dialog.getByText(message, { exact: true })).toBeVisible();
    await dialog.getByRole("link", { name: "Open full details" }).click();
    await expect(page).toHaveURL(/\/catalog\/sections\/9902004\?homeworkId=/);
    await expect(dialog.getByText(message, { exact: true })).toBeVisible();
  } finally {
    await expect(
      await page.request.delete(`/api/community/comments/${id}`),
    ).toBeOK();
  }
});

test("retain a section homework draft and retry unconfirmed edits and deletions", async ({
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

  const { id: sectionId } = await (
    await page.request.get("/api/catalog/sections/9902005")
  ).json();
  const title = `Matrix decomposition ${crypto.randomUUID()}`;
  const revised = `Revised ${title}`;
  const description = "Compare the two solutions.";
  const base = "/api/community/section-homeworks";
  const created = await page.request.post(base, {
    data: { sectionId, title, description },
  });
  await expect(created).toBeOK();
  const { id } = await created.json();
  const resource = `${base}/${id}`;
  const route = `/catalog/sections/9902005?homeworkId=${id}`;
  try {
    await page.goto(route);
    const details = page.getByRole("dialog", { name: title, exact: true });
    await expect(details.getByText(description)).toBeVisible();
    const draft = "A question about the second step";
    await details.getByRole("button", { name: "Post comment" }).click();
    await details.getByRole("textbox", { name: "Comment body" }).fill(draft);
    await details.getByRole("button", { name: "More details" }).click();
    await page.getByRole("menuitem", { name: "Edit details" }).click();
    const editor = page.getByRole("dialog", { name: "Edit details" });
    const field = editor.getByRole("textbox", { name: "Title", exact: true });
    await field.fill(revised);
    const save = editor.getByRole("button", { name: "Save changes" });
    await expect(save).toBeInViewport({ ratio: 1 });
    await page.context().setOffline(true);
    await save.click();
    await expect(editor.getByRole("alert")).toContainText(
      "confirm the changes",
    );
    await expect(field).toHaveValue(revised);
    await page.context().setOffline(false);
    expect(
      (await (await page.request.get(resource)).json()).homework.title,
    ).toBe(title);
    await save.click();

    const updated = page.getByRole("dialog", { name: revised, exact: true });
    await expect(updated.getByText(description)).toBeVisible();
    await expect(
      updated.getByRole("textbox", { name: "Comment body" }),
    ).toHaveValue(draft);
    expect(
      (await (await page.request.get(resource)).json()).homework.title,
    ).toBe(revised);

    // Open the regular list row, whose summary omits the full description.
    await page.goto("/catalog/sections/9902005");
    const row = page
      .locator("#homework")
      .getByRole("button", { name: revised, exact: true });
    await row.click();
    await expect(updated.getByText(description)).toBeVisible();
    await updated.getByRole("button", { name: "Mark as complete" }).click();
    await expect(
      updated.getByRole("button", { name: "Mark as incomplete" }),
    ).toBeEnabled();
    await expect(updated.getByText(description)).toBeVisible();
    const item = await page.request.get(resource);
    await expect(item).toBeOK();
    expect((await item.json()).homework.completion.completedAt).toBeTruthy();

    await updated.getByRole("button", { name: "More details" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const confirmation = page.getByRole("alertdialog", {
      name: "Delete homework",
    });
    await expect(confirmation).toContainText(revised);
    const remove = confirmation.getByRole("button", { name: "Delete" });
    await page.context().setOffline(true);
    await remove.click();
    await expect(confirmation.getByRole("alert")).toContainText(
      "confirm deletion",
    );
    await page.context().setOffline(false);
    await expect(await page.request.get(resource)).toBeOK();
    await remove.click();
    await expect(confirmation).toHaveCount(0);
    await expect(updated).toHaveCount(0);
    expect((await page.request.get(resource)).status()).toBe(404);
    await expect(row).toHaveCount(0);
    await page.goto(route);
    await expect(
      page.getByRole("button", { name: "Create", exact: true }),
    ).toBeEnabled();
    await expect(updated).toHaveCount(0);
    await expect(row).toHaveCount(0);
  } finally {
    await page.context().setOffline(false);
    if ((await page.request.get(resource)).ok()) {
      await expect(await page.request.delete(resource)).toBeOK();
    }
  }
});

test("a collaborator can rename homework without overwriting a newer description or rounding its deadline", async ({
  page,
  request,
}) => {
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();

  const { id: sectionId } = await (
    await request.get("/api/catalog/sections/9902005")
  ).json();
  const title = `Group project ${crypto.randomUUID()}`;
  const importedTitle = title.replace("Group ", "Group\n");
  const description = "Use the updated dataset.";
  const submissionDueAt = "2027-01-02T15:59:59.000Z";
  const base = "/api/community/section-homeworks";
  const created = await request.post(base, {
    data: {
      sectionId,
      title: importedTitle,
      description: "Use the original dataset.\r\nSee the appendix.",
      submissionDueAt,
    },
  });
  await expect(created).toBeOK();
  const { id, homework } = await created.json();
  const resource = `${base}/${id}`;
  try {
    await page.goto(`/catalog/sections/9902005?homeworkId=${id}`);
    const details = page.getByRole("dialog", { name: title });
    await details.getByRole("button", { name: "More details" }).click();
    const edit = page.getByRole("menuitem", { name: "Edit details" });
    await expect(edit).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Delete" })).toHaveCount(0);
    await edit.click();
    const editor = page.getByRole("dialog", { name: "Edit details" });
    const save = editor.getByRole("button", { name: "Save changes" });
    const titleInput = editor.getByRole("textbox", {
      name: "Title",
      exact: true,
    });
    await expect(titleInput).toHaveValue(title);
    await save.click();
    await expect(editor).toBeHidden();
    const unchanged = await request.get(resource);
    await expect(unchanged).toBeOK();
    const snapshot = await unchanged.json();
    expect(snapshot.homework.title).toBe(importedTitle);
    expect(snapshot.auditLogs).toHaveLength(1);

    await details.getByRole("button", { name: "More details" }).click();
    await edit.click();
    await titleInput.fill(`New ${title}`);
    await expect(
      await request.patch(resource, {
        data: { description, requiresTeam: true },
      }),
    ).toBeOK();
    await save.click();
    const updated = page.getByRole("dialog", { name: `New ${title}` });
    await expect(updated).toBeVisible();
    const read = await request.get(resource);
    await expect(read).toBeOK();
    const { homework: saved } = await read.json();
    expect(saved).toMatchObject({
      id,
      createdById: homework.createdById,
      title: `New ${title}`,
      description: { content: description },
      requiresTeam: true,
    });
    expect(Date.parse(saved.submissionDueAt)).toBe(Date.parse(submissionDueAt));
    await expect(updated.getByText(description)).toBeVisible();
  } finally {
    await expect(await request.delete(resource)).toBeOK();
  }
});

test("section homework confirmations can be retried only by the account that opened them", async ({
  page,
  request,
}) => {
  const owner = {
    email: "dev-user@debug.local",
    password: "dev-debug-password",
  };
  const other = {
    email: "dev-admin@debug.local",
    password: "dev-admin-password",
  };
  const authTab = await page.context().newPage();
  const signOut = async () => {
    await expect(
      await authTab.request.post("/api/auth/sign-out", { data: {} }),
    ).toBeOK();
  };
  const signIn = async (account: typeof owner) => {
    await expect(
      await authTab.request.post("/api/auth/sign-in/email", { data: account }),
    ).toBeOK();
  };
  const switchAccount = async (account: typeof owner) => {
    await signOut();
    await signIn(account);
  };

  const title = `Practice set ${crypto.randomUUID()}`;
  const changedTitle = `Revised ${title}`;
  const description = "Compare both approaches.";
  const coursePath = "/catalog/sections/9902002";
  const restPath = "/api/community/section-homeworks";
  const listPath = `${restPath}?sectionJwId=9902002&pageSize=50`;
  const auditPath = `${restPath}/audit?sectionJwId=9902002`;
  const search = async () => {
    const list = await request.get(listPath);
    await expect(list).toBeOK();
    return (await list.json()).data.filter(
      (row: { title: string }) =>
        row.title === title || row.title === changedTitle,
    ) as Array<{ id: string; title: string }>;
  };
  const activity = async (homeworkId?: string) => {
    const audit = await request.get(auditPath);
    await expect(audit).toBeOK();
    return (await audit.json()).auditLogs.filter(
      (row: { homeworkId: string | null }) =>
        !homeworkId || row.homeworkId === homeworkId,
    );
  };

  await signIn(owner);
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  const profile = await page.request.get("/api/account/profile");
  await expect(profile).toBeOK();
  const { id: ownerId } = await profile.json();
  const beforeCreate = await activity();

  try {
    await page.goto(coursePath);
    await page.getByRole("button", { name: "Create", exact: true }).click();
    const create = page.getByRole("dialog", { name: "New Homework" });
    const draftTitle = create.getByRole("textbox", {
      name: "Title",
      exact: true,
    });
    const draftDescription = create.getByRole("textbox", { name: "Details" });
    const publish = create.getByRole("button", { name: "Create homework" });
    await draftTitle.fill(title);
    await draftDescription.fill(description);
    await signOut();
    await publish.click();
    await expect(create.getByRole("alert")).toContainText("Signed out.");

    await signIn(other);
    await publish.click();
    await expect(create.getByRole("alert")).toContainText("Account changed.");
    await expect(draftTitle).toHaveValue(title);
    await expect(draftDescription).toHaveValue(description);
    expect(await search()).toHaveLength(0);
    expect(await activity()).toEqual(beforeCreate);

    await switchAccount(owner);
    await publish.press("Enter");
    await expect(create).toBeHidden();
    const created = await search();
    expect(created).toHaveLength(1);
    const [{ id: homeworkId }] = created;
    const resource = `${restPath}/${homeworkId}`;
    const afterCreate = await activity(homeworkId);
    expect(afterCreate).toMatchObject([
      {
        action: "created",
        actorId: ownerId,
        homeworkId,
      },
    ]);

    await page
      .locator("#homework")
      .getByRole("button", { name: title, exact: true })
      .click();
    const detail = page.getByRole("dialog", { name: title, exact: true });
    await detail.getByRole("button", { name: "More details" }).click();
    await page.getByRole("menuitem", { name: "Edit details" }).click();
    const edit = page.getByRole("dialog", { name: "Edit details" });
    const revised = edit.getByRole("textbox", { name: "Title", exact: true });
    const save = edit.getByRole("button", { name: "Save changes" });
    await revised.fill(changedTitle);
    await switchAccount(other);
    await save.click();
    await expect(edit.getByRole("alert")).toContainText("Account changed.");
    await expect(revised).toHaveValue(changedTitle);
    expect(await search()).toEqual(created);
    expect(await activity(homeworkId)).toEqual(afterCreate);

    await switchAccount(owner);
    await save.press("Enter");
    await expect(edit).toBeHidden();
    const afterEdit = await activity(homeworkId);
    expect(afterEdit).toMatchObject([
      {
        action: "updated",
        actorId: ownerId,
        homeworkId,
      },
      {
        action: "created",
        actorId: ownerId,
        homeworkId,
      },
    ]);

    const updated = page.getByRole("dialog", {
      name: changedTitle,
      exact: true,
    });
    await updated.getByRole("button", { name: "More details" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Delete homework" });
    const remove = confirm.getByRole("button", { name: "Delete" });
    await switchAccount(other);
    await remove.click();
    await expect(confirm.getByRole("alert")).toContainText("Account changed.");
    await expect(confirm).toContainText(changedTitle);
    await expect(await request.get(resource)).toBeOK();
    expect(await activity(homeworkId)).toEqual(afterEdit);

    await switchAccount(owner);
    await remove.press("Enter");
    await expect(confirm).toBeHidden();
    expect((await request.get(resource)).status()).toBe(404);
    expect(await activity(homeworkId)).toMatchObject([
      {
        action: "deleted",
        actorId: ownerId,
        homeworkId,
      },
      {
        action: "updated",
        actorId: ownerId,
        homeworkId,
      },
      {
        action: "created",
        actorId: ownerId,
        homeworkId,
      },
    ]);
  } finally {
    const remaining = await search();
    if (remaining.length) {
      await switchAccount(owner);
      for (const { id } of remaining) {
        await expect(await page.request.delete(`${restPath}/${id}`)).toBeOK();
      }
    }
    await authTab.close();
  }
});
