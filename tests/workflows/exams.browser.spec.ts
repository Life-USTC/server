import { expect, test } from "@playwright/test";

test("signed exams keep section and semester context when filtering and following offering links", async ({
  page,
}, testInfo) => {
  const mobile = testInfo.project.name === "mobile";
  await page.setViewportSize({ width: mobile ? 390 : 1280, height: 1000 });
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
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  const initialExams = await page.request.get("/api/workspace/exams");
  await expect(initialExams).toBeOK();
  const examFacts = await initialExams.json();

  const course = "Cryptographic Engineering: Principles and Practice";
  const offerings = [
    {
      code: "IS3003.01",
      semester: "Spring 2026",
      jwId: 9902001,
      date: "2026-05-09",
    },
    {
      code: "IS3003.02",
      semester: "Fall 2025",
      jwId: 9902005,
      date: "2026-02-14",
    },
  ];
  expect(examFacts.pagination.total).toBe(5);
  expect(examFacts.data).toHaveLength(5);
  for (const { code, jwId } of offerings) {
    expect(examFacts.data).toContainEqual(
      expect.objectContaining({
        section: expect.objectContaining({ code, jwId }),
      }),
    );
  }

  const main = page.getByRole("main");
  const offeringLinkSelector = 'a[href^="/catalog/sections/"][href$="#exams"]';
  const rows = main
    .locator('[data-slot="item"]:visible')
    .filter({ has: page.locator(offeringLinkSelector) });
  const headers = main.locator('[data-slot="table-column-header"]:visible');
  const apply = main.getByRole("button", {
    name: "Apply filters",
    exact: true,
  });
  const writeAction = /\b(add|create|edit|delete|remove|complete)\b/i;

  const response = await page.goto("/workspace/exams");
  expect(response?.status()).toBe(200);
  const view = main.getByRole("group", { name: "Display mode" });
  await expect(view.getByRole("button", { name: "Cards" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const unknownDate = "Environmental Microbiology";
  const undated = rows.filter({ hasText: unknownDate });
  await expect(undated).toHaveCount(1);
  await expect(undated).toContainText("Date TBD");
  await expect(undated.getByText("一教101", { exact: true })).toBeVisible();
  await expect(undated.locator('a[href^="/catalog/rooms/"]')).toHaveCount(0);
  await expect(undated).not.toContainText("Upcoming");
  const tableButton = view.getByRole("button", { name: "Table" });
  await tableButton.press("Enter");
  await expect(tableButton).toBeFocused();
  const table = main.getByRole("table");
  await expect(table).toBeVisible();
  const unknownRow = table.getByRole("row").filter({ hasText: unknownDate });
  await expect(unknownRow).toContainText("Date TBD");
  await expect(unknownRow.getByText("一教101", { exact: true })).toBeVisible();
  await expect(unknownRow.locator('a[href^="/catalog/rooms/"]')).toHaveCount(0);
  await expect(unknownRow).not.toContainText("Upcoming");
  const cardsButton = view.getByRole("button", { name: "Cards" });
  await cardsButton.press("Space");
  await expect(cardsButton).toBeFocused();
  const dateFilter = headers.getByRole("button", { name: "Date", exact: true });
  const clearDate = page
    .locator('[data-filter-field="completion"]:visible')
    .getByRole("button", { name: "Clear", exact: true });
  await test.step("separate undated exams from published dates without a network round trip", async () => {
    await page.context().setOffline(true);
    try {
      await dateFilter.press("Enter");
      const picker = page.getByRole("dialog", { name: "Date", exact: true });
      const upcoming = picker.getByRole("checkbox", { name: "Upcoming" });
      const pending = picker.getByRole("checkbox", { name: "Date TBD" });
      await expect(upcoming).toBeChecked();
      await expect(pending).toBeChecked();
      await pending.press("Space");
      await page.keyboard.press("Escape");
      await expect(dateFilter).toBeFocused();
      await expect(undated).toHaveCount(1);
      await apply.click();
      await expect(undated).toHaveCount(0);
      await dateFilter.click();
      await expect(pending).not.toBeChecked();
      await upcoming.uncheck();
      await pending.check();
      await page.keyboard.press("Escape");
      await apply.click();
      await expect(rows).toHaveCount(1);
      await expect(undated).toHaveCount(1);
      await expect(
        main.getByRole("button", {
          name: "Remove condition: Status: Date TBD",
        }),
      ).toBeVisible();
    } finally {
      await page.context().setOffline(false);
    }
  });
  await dateFilter.click();
  await clearDate.click();
  await page.mouse.move(0, 0);
  await page.keyboard.press("Escape");
  await apply.click();
  await expect(rows).toHaveCount(5);
  await expect(
    main.locator('a[href="/catalog/sections/9902006#exams"]'),
  ).toHaveCount(0);

  await test.step("apply course and batch filters together", async () => {
    const more = main.getByRole("button", { name: "Filters", exact: true });
    if (mobile) {
      await page.setViewportSize({ width: 320, height: 760 });
      await more.press("Enter");
      await expect(more).toHaveAttribute("aria-expanded", "true");
      await expect(
        main.getByRole("button", { name: "People", exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(320);
    }
    for (const { label, field, value } of [
      { label: "Course Name", field: "course", value: course },
      { label: "Batch", field: "examBatch", value: "Final Exam 2026 Spring" },
    ]) {
      await headers.getByRole("button", { name: label, exact: true }).click();
      await page
        .locator(`[data-filter-field="${field}"]:visible`)
        .getByRole("checkbox", { name: value, exact: true })
        .check();
      await expect(rows).toHaveCount(5);
      await page.mouse.move(0, 0);
      await page.keyboard.press("Escape");
    }
    await apply.click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(offerings[0].code);

    if (mobile) {
      await expect(more).toHaveAttribute("aria-expanded", "false");
      await more.click();
    }
    await headers.getByRole("button", { name: "Batch", exact: true }).click();
    await page
      .locator('[data-filter-field="examBatch"]:visible')
      .getByRole("button", { name: "Clear", exact: true })
      .click();
    await expect(rows).toHaveCount(1);
    await page.mouse.move(0, 0);
    await page.keyboard.press("Escape");
    await apply.click();
    await expect(rows).toHaveCount(2);
    await tableButton.click();
    await expect(table.locator("tbody tr")).toHaveCount(2);
    await cardsButton.click();
    await expect(rows).toHaveCount(2);
    await main
      .getByRole("button", {
        name: `Remove condition: Course Name: ${course}`,
        exact: true,
      })
      .click();
    await expect(rows).toHaveCount(5);
    if (mobile) await page.setViewportSize({ width: 390, height: 1000 });
  });

  await test.step("follow both section links from the signed exam list", async () => {
    await expect(main.getByRole("button", { name: writeAction })).toHaveCount(
      0,
    );
    await expect(
      main.locator('textarea, [contenteditable="true"]'),
    ).toHaveCount(0);
    for (const [index, { code, semester, jwId, date }] of offerings.entries()) {
      if (index > 0) {
        await page.goBack();
        await dateFilter.click();
        await clearDate.click();
        await page.mouse.move(0, 0);
        await page.keyboard.press("Escape");
        await apply.click();
        await expect(rows).toHaveCount(5);
      }
      const href = `/catalog/sections/${jwId}#exams`;
      const link = page.locator(`a[href="${href}"]`).filter({ visible: true });
      const row = rows.filter({ has: link });
      await expect(row).toContainText(course);
      await expect(row).toContainText(code);
      await expect(row).toContainText(semester);
      const courseLink = row.getByRole("link", {
        name: `${course} (${semester}`,
      });
      await expect(courseLink).toHaveAttribute("href", href);
      await expect(
        row.getByRole("link", { name: "More Details", exact: true }),
      ).toHaveAttribute("href", href);
      await courseLink.click();
      await expect(page).toHaveURL(
        new RegExp(`/catalog/sections/${jwId}#exams$`),
      );
      const sectionExams = page.locator("#exams");
      const examTable = sectionExams.getByRole("table", {
        name: "Exam schedule",
        exact: true,
      });
      await expect(examTable.getByRole("columnheader")).toHaveText([
        "Exam Type",
        "Date",
        "Time",
        "Location",
        "Mode",
      ]);
      await expect(
        examTable.getByRole("cell", { name: date, exact: true }),
      ).toBeVisible();
      if (mobile) {
        await expect
          .poll(() =>
            examTable.evaluate(
              (table) =>
                table.getBoundingClientRect().width <=
                (table.parentElement?.getBoundingClientRect().width ?? 0) + 1,
            ),
          )
          .toBe(true);
      }
      await expect(
        examTable.getByRole("button", { name: writeAction }),
      ).toHaveCount(0);
    }
  });

  const examsAfterBrowsing = await page.request.get("/api/workspace/exams");
  await expect(examsAfterBrowsing).toBeOK();
  expect(await examsAfterBrowsing.json()).toEqual(examFacts);

  const subscriptions = await page.request.get(
    "/api/workspace/subscriptions/current",
  );
  await expect(subscriptions).toBeOK();
  expect((await subscriptions.json()).subscription.sections).toContainEqual(
    expect.objectContaining({ jwId: 9902006 }),
  );
});
