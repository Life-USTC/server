import { expect, type Locator, type Page, test } from "@playwright/test";
import { Client } from "pg";

const owner = "dev-user@debug.local";
const role = /^(班级身份|Role in this class)( · .+)?$/;
const endpoint = "/api/workspace/subscriptions/9902001";
const membership = `
  SELECT subscription.kind
  FROM "UserSectionSubscription" subscription
  JOIN "User" u ON u.id = subscription."userId"
  JOIN "Section" s ON s.id = subscription."sectionId"
  WHERE u.email = $1 AND s."jwId" = 9902001
`;

async function enlargeText(page: Page) {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
}

async function expectDialogFits(dialog: Locator) {
  await expect(dialog).toBeVisible();
  await expect
    .poll(() => dialog.evaluate((node) => node.scrollWidth - node.clientWidth))
    .toBe(0);
}

test.beforeEach(async ({ page }) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: owner, password: "dev-debug-password" },
    }),
  ).toBeOK();
});

test("each section role persists across languages, layouts and reopening the editor", async ({
  page,
}) => {
  const subscriptions = "/api/workspace/subscriptions/current";
  const before = await page.request.get(subscriptions);
  await expect(before).toBeOK();
  const initialSections: { jwId: number; kind: string }[] = (
    await before.json()
  ).subscription.sections;
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const row = page
    .locator("main [data-grouped-by=semester] li:visible")
    .filter({
      has: page.locator('a[href="/catalog/sections/9902001"]'),
    });
  const edit = row.getByRole("button", { name: role });
  const dialog = page.getByRole("dialog", { name: role });
  await db.connect();
  try {
    expect((await db.query(membership, [owner])).rows).toEqual([
      { kind: "regular" },
    ]);
    for (const locale of ["zh-cn", "en-us"]) {
      await expect(
        await page.request.post("/api/account/preferences", {
          data: { locale },
        }),
      ).toBeOK();
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 844 });
        if (width === 1280) {
          await page.goto("/workspace/subscriptions");
          await expect(page.locator("html")).toHaveAttribute("lang", locale);
        }
        for (const [kind, name] of [
          ["teaching_assistant", /^(助教|Teaching assistant)$/],
          ["auditor", /^(旁听|Auditor)$/],
          ["regular", /^(普通|Regular)$/],
        ] as const) {
          await edit.click();
          const option = dialog.getByRole("radio", { name });
          await option.click();
          const saved = page.waitForResponse(
            (r) =>
              r.request().method() === "PATCH" && r.url().endsWith(endpoint),
          );
          await dialog.getByRole("button", { name: /^(保存|Save)$/ }).click();
          expect((await saved).status()).toBe(200);
          await expect(dialog).toBeHidden();
          expect((await db.query(membership, [owner])).rows).toEqual([
            { kind },
          ]);
          await edit.click();
          await expect(option).toBeChecked();
          await page.keyboard.press("Escape");
        }
      }
    }
    await expect(dialog).toBeHidden();
    const after = await page.request.get(subscriptions);
    await expect(after).toBeOK();
    const sections = (await after.json()).subscription.sections;
    expect(sections).toHaveLength(initialSections.length);
    for (const { jwId, kind } of initialSections) {
      expect(sections).toContainEqual(expect.objectContaining({ jwId, kind }));
    }
  } catch (error) {
    await page.request.patch(endpoint, { data: { kind: "regular" } });
    throw error;
  } finally {
    await db.end();
  }
});

test("personal calendar shows the course role inside and outside the selected semester", async ({
  page,
  isMobile,
}) => {
  const locale = isMobile ? "zh-cn" : "en-us";
  const title = isMobile
    ? "密码工程原理与实践"
    : "Cryptographic Engineering: Principles and Practice";
  const ta = isMobile ? "助教" : "TA";
  const auditor = isMobile ? "旁听" : "Auditor";
  const setRole = async (
    kind: "regular" | "auditor" | "teaching_assistant",
  ) => {
    await expect(
      await page.request.patch(endpoint, { data: { kind } }),
    ).toBeOK();
  };
  await expect(
    await page.request.post("/api/account/preferences", { data: { locale } }),
  ).toBeOK();
  const day = page.locator('button[data-date="2026-04-30"]');
  const course = page.locator(
    '#agenda-2026-04-30 a[href="/catalog/sections/9902001#schedule"]',
  );
  const openCalendar = async (semester: number) => {
    await page.goto(
      `/workspace/calendar?calendarDay=2026-04-30&calendarView=day&calendarSemester=${semester}`,
    );
    await expect(day).toHaveAttribute("aria-pressed", "true");
    await expect(day).toHaveAccessibleName(/2 events|2 项安排/);
    await expect(course.getByText(title, { exact: true })).toBeVisible();
  };

  await openCalendar(1);
  const regularDay = await day.getAttribute("aria-label");
  await expect(course.locator("[data-slot=badge]")).toHaveCount(0);
  try {
    await setRole("teaching_assistant");
    await openCalendar(1);
    await expect(course.getByText(ta, { exact: true })).toBeVisible();
    await expect(day).toHaveAccessibleName(new RegExp(ta));
    await expect(day.getByText(ta, { exact: true })).toBeVisible({
      visible: !isMobile,
    });
    await day.press("ArrowLeft");
    await expect(page.locator('button[data-date="2026-04-29"]')).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(day).toBeFocused();
    await expect(course.getByText(ta, { exact: true })).toBeVisible();

    // The same date comes from the range endpoint with another term selected.
    await setRole("auditor");
    await openCalendar(2);
    await expect(course.getByText(auditor, { exact: true })).toBeVisible();
    await expect(day).toHaveAccessibleName(new RegExp(auditor));
    await expect(course.getByText(ta, { exact: true })).toHaveCount(0);
    if (isMobile) {
      await page.setViewportSize({ width: 320, height: 740 });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
      await expect(course.getByText(auditor, { exact: true })).toBeVisible();
      expect(
        await page.evaluate(() => {
          const root = document.documentElement;
          return root.scrollWidth <= root.clientWidth;
        }),
      ).toBe(true);
    }
  } finally {
    await setRole("regular");
  }
  await openCalendar(1);
  await expect(day).toHaveAccessibleName(regularDay ?? "");
  await expect(course.locator("[data-slot=badge]")).toHaveCount(0);
});

test("a section role stays selected and a failed save can be retried without losing the editor", async ({
  page,
  isMobile,
}) => {
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  await page.goto("/workspace/subscriptions");
  const row = page
    .locator("main [data-grouped-by=semester] li:visible")
    .filter({
      has: page.locator('a[href="/catalog/sections/9902001"]'),
    });
  const edit = row.getByRole("button", { name: role });
  const dialog = page.getByRole("dialog", { name: role });
  await edit.click();
  await expect(dialog).toContainText("IS3003.01");
  if (isMobile) {
    await page.setViewportSize({ width: 320, height: 640 });
    await enlargeText(page);
  }
  await expectDialogFits(dialog);
  const choices = dialog.getByRole("radiogroup", { name: role });
  const regular = choices.getByRole("radio", { name: "Regular" });
  await regular.click();
  await expect(regular).toBeChecked();
  const auditor = dialog.getByRole("radio", { name: "Auditor" });
  await regular.press(isMobile ? "ArrowDown" : "ArrowRight");
  await expect(auditor).toBeFocused();
  await expect(auditor).toBeChecked();
  const save = dialog.getByRole("button", { name: "Save" });
  await page.context().setOffline(true);
  try {
    await save.click();
    await expect(dialog.getByRole("alert")).toContainText(
      "Couldn’t confirm the role change. Try again.",
    );
    await expect(auditor).toBeChecked();
  } finally {
    await page.context().setOffline(false);
  }

  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    // Hold just this membership until the user tries to dismiss the pending edit.
    await db.query("BEGIN");
    try {
      await db.query("SET LOCAL idle_in_transaction_session_timeout = '8s'");
      expect(
        (await db.query(`${membership} FOR UPDATE OF subscription`, [owner]))
          .rows,
      ).toEqual([{ kind: "regular" }]);
      const saving = page.waitForRequest(
        (request) =>
          request.method() === "PATCH" && request.url().endsWith(endpoint),
      );
      await save.click();
      await saving;
      await page.keyboard.press("Escape");
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByRole("button", { name: "Saving…" }),
      ).toBeDisabled();
      await expect(auditor).toBeDisabled();
      await expect(
        dialog.getByRole("button", { name: "Cancel" }),
      ).toBeDisabled();
      await expect(dialog.getByRole("button", { name: "Close" })).toHaveCount(
        0,
      );
    } finally {
      await db.query("ROLLBACK");
    }
    await expect(dialog).toBeHidden();
    expect((await db.query(membership, [owner])).rows).toEqual([
      { kind: "auditor" },
    ]);
    if (isMobile) {
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          ),
        )
        .toBe(0);
    }
    await edit.click();
    await expect(auditor).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  } finally {
    await db.end();
    await expect(
      await page.request.patch(endpoint, { data: { kind: "regular" } }),
    ).toBeOK();
  }
});

test("dismissed imports stay closed and an obsolete match cannot replace a new search", async ({
  page,
}) => {
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  await page.goto("/workspace/subscriptions");
  const main = page.getByRole("main");
  const bulk = main.getByRole("button", {
    name: "Import sections",
    exact: true,
  });
  const dialog = page.getByRole("dialog");
  const codes = dialog.getByRole("textbox");
  for (const close of ["Escape", "Close", "Cancel"]) {
    await bulk.click();
    await expect(codes).toHaveValue("");
    await codes.fill("IS3003.01");
    if (close === "Escape") await codes.press("Escape");
    else await dialog.getByRole("button", { name: close, exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(bulk).toBeFocused();
  }

  await bulk.click();
  await dialog.getByRole("combobox").selectOption({ label: "Spring 2026" });
  await codes.fill("IS3003.01");
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    // Keep the lookup pending while the owner closes it and starts another action.
    await db.query("BEGIN");
    await db.query('LOCK TABLE "Section" IN ACCESS EXCLUSIVE MODE');
    const pending = page.waitForRequest(
      "**/api/workspace/subscriptions/query",
      { timeout: 5_000 },
    );
    await dialog.getByRole("button", { name: "Match sections" }).click();
    const lookup = await pending;
    const aborted = page.waitForEvent("requestfailed", {
      predicate: (request) => request === lookup,
      timeout: 5_000,
    });
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await main
      .getByRole("button", { name: "Save section", exact: true })
      .click();
    await aborted;
  } finally {
    await db.query("ROLLBACK");
    await db.end();
  }
  await expect(dialog).toHaveAccessibleName("Save section");
  await dialog.getByRole("combobox").selectOption({ label: "Spring 2026" });
  await dialog.getByRole("textbox").fill("IS3003");
  await dialog.getByRole("textbox").press("Enter");
  const owned = dialog.getByRole("checkbox", { name: /IS3003\.01/ });
  await expect(
    dialog.getByRole("group", { name: "1 section found" }),
  ).toBeVisible();
  await expect(owned).toBeDisabled();
  await expect(owned).toBeChecked();
  await expect(
    dialog.getByRole("link", {
      name: "Schedule for IS3003.01 (opens in a new tab)",
    }),
  ).toHaveAttribute("href", "/catalog/sections/9902001#schedule");
  await expect(dialog).toContainText("All matches are already saved.");
  await expect(
    dialog.getByRole("button", { name: "Save (0 selected)" }),
  ).toBeDisabled();
  const query = dialog.getByRole("textbox");
  await query.fill("UNKNOWN999999");
  await expect(owned).toHaveCount(0);
  await query.press("Enter");
  await expect(dialog).toContainText("No sections found");
  await query.fill("IS3003");
  await dialog.getByRole("combobox").selectOption({ label: "Fall 2025" });
  await expect(owned).toHaveCount(0);
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
  await expect(
    dialog.getByRole("checkbox", { name: /IS3003\.02/ }),
  ).toBeDisabled();
});

test("a bulk review keeps corrections and saves only newly selected sections", async ({
  page,
  isMobile,
}) => {
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  type Membership = {
    userId: string;
    sectionId: number;
    kind: string;
    createdAt: Date;
  };
  let original: Membership | undefined;
  try {
    const removed = await db.query<Membership>(
      `DELETE FROM "UserSectionSubscription" m USING "User" u, "Section" s
     WHERE m."userId" = u.id AND m."sectionId" = s.id AND u.email = $1 AND s."jwId" = 9902001
     RETURNING m.*`,
      [owner],
    );
    original = removed.rows[0];
    if (!original) throw new Error("Missing seeded subscription");
    await page.goto("/workspace/subscriptions");
    const main = page.getByRole("main");
    const dialog = page.getByRole("dialog");
    await main.getByRole("button", { name: "Import sections" }).click();
    const match = dialog.getByRole("button", { name: "Match sections" });
    const text = "IS3003.09\nENVS3002.01";
    await dialog.getByRole("combobox").selectOption({ label: "Spring 2026" });
    await dialog.getByRole("textbox").fill(text);
    await match.click();
    await expect(dialog).toContainText("IS3003.09");
    await expect(
      dialog.getByRole("checkbox", { name: /ENVS3002\.01/ }),
    ).toBeDisabled();
    await dialog.getByRole("button", { name: "Edit codes" }).click();
    const field = dialog.getByRole("textbox");
    await expect(field).toHaveValue(text);
    await expect(field).toBeFocused();
    await field.fill(text.replace(".09", ".01"));
    await match.click();
    const choice = dialog.getByRole("checkbox", { name: /IS3003\.01/ });
    await expect(choice).toBeChecked();
    const schedule = dialog.getByRole("link", {
      name: "Schedule for IS3003.01 (opens in a new tab)",
    });
    await choice.press("Tab");
    await expect(schedule).toBeFocused();
    const [preview] = await Promise.all([
      page.context().waitForEvent("page"),
      schedule.press("Enter"),
    ]);
    try {
      await expect(preview).toHaveURL("/catalog/sections/9902001#schedule");
      await expect(
        preview
          .getByRole("region", { name: "Class schedule" })
          .getByRole("table"),
      ).toBeVisible();
    } finally {
      await preview.close();
    }
    await expect(choice).toBeChecked();
    await expect(dialog).toHaveAccessibleName("1 section selected");
    expect((await db.query(membership, [owner])).rows).toHaveLength(0);
    await expect(
      dialog.getByRole("group", { name: "1 section selected" }),
    ).toBeVisible();
    await choice.press("Space");
    await expect(dialog).toHaveAccessibleName("0 sections selected");
    await expect(
      dialog.getByRole("button", { name: "Save (0 selected)" }),
    ).toBeDisabled();
    await choice.press("Space");
    const save = dialog.getByRole("button", { name: "Save 1 section" });
    if (isMobile) {
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
      await expect
        .poll(() =>
          save.evaluate((button) => button.scrollWidth <= button.clientWidth),
        )
        .toBe(true);
    }
    await page.context().setOffline(true);
    try {
      await save.click();
      await expect(dialog.getByRole("alert")).toContainText(
        "Could not confirm",
      );
      await expect(choice).toBeChecked();
    } finally {
      await page.context().setOffline(false);
    }
    expect((await db.query(membership, [owner])).rows).toHaveLength(0);

    await db.query("BEGIN");
    try {
      await db.query('LOCK TABLE "UserSectionSubscription" IN SHARE MODE');
      const posting = page.waitForRequest(
        "**/api/workspace/subscriptions/batch",
        { timeout: 5_000 },
      );
      await save.click();
      expect((await posting).postDataJSON()).toEqual({
        action: "add",
        sectionIds: [original.sectionId],
      });
      await page.keyboard.press("Escape");
      await expect(choice).toBeDisabled();
      await expect(
        dialog.getByRole("button", { name: "Cancel" }),
      ).toBeDisabled();
    } finally {
      await db.query("ROLLBACK");
    }
    await expect(dialog).toBeHidden();
    await expect(
      main.locator('a[href="/catalog/sections/9902001"]:visible').first(),
    ).toBeVisible();
    expect((await db.query(membership, [owner])).rows).toEqual([
      { kind: "regular" },
    ]);
  } finally {
    if (original) {
      const { userId, sectionId, kind, createdAt } = original;
      await db.query(
        `INSERT INTO "UserSectionSubscription" ("userId", "sectionId", kind, "createdAt")
         VALUES ($1, $2, $3, $4)
         ON CONFLICT ("userId", "sectionId") DO UPDATE
         SET kind = EXCLUDED.kind, "createdAt" = EXCLUDED."createdAt"`,
        [userId, sectionId, kind, createdAt],
      );
    }
    await db.end();
  }
});

test("an empty subscription filter can be corrected without losing other drafts", async ({
  page,
}) => {
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  await page.goto("/workspace/subscriptions");
  const main = page.getByRole("main");
  const query = main.getByRole("searchbox", {
    name: /Search by course name/,
  });
  const filters = main.getByRole("button", {
    name: "Filters",
    exact: true,
  });
  const list = main
    .locator('a[href^="/catalog/sections/"]:visible')
    .filter({ hasText: /\S/ });
  await expect(list).toHaveCount(6);
  await filters.click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  const credits = sheet.getByRole("spinbutton", {
    name: "Credits",
    exact: true,
  });
  await sheet
    .getByRole("combobox", { name: /Credits/ })
    .selectOption("between");
  await credits.fill("2.5");
  const upper = sheet.getByRole("spinbutton", { name: /Upper bound/ });
  await upper.fill("2");
  await sheet.getByRole("button", { name: "Apply filters" }).click();
  await expect(sheet.getByRole("alert")).toContainText("lower first");
  await expect(credits).toHaveValue("2.5");
  await upper.fill("3");
  await sheet.getByRole("button", { name: "Apply filters" }).click();
  await expect(sheet).toBeHidden();
  await expect(list).toHaveCount(2);
  await expect(main.getByRole("heading", { name: /Fall 2025/ })).toHaveCount(0);

  await query.fill("no such class");
  await expect(list).toHaveCount(2);
  await query.press("Enter");
  await expect(list).toHaveCount(0);
  await expect(main.getByText("No matching sections")).toBeVisible();
  await expect(main.getByText("No saved sections")).toHaveCount(0);
  const applied = main.getByRole("group", { name: "Filters" });
  await expect(applied.getByRole("link")).toHaveCount(3);
  await query.fill("IS3003.01");
  await applied.getByRole("link", { name: /Clear.*Credits.*2\.5.*3/ }).click();
  await expect(query).toHaveValue("IS3003.01");
  await expect(list).toHaveCount(0);
  await query.press("Enter");
  await expect(list).toHaveCount(1);
  await expect(list.first()).toHaveAttribute(
    "href",
    "/catalog/sections/9902001",
  );
  await applied.getByRole("link", { name: /IS3003\.01/ }).click();
  await expect(list).toHaveCount(6);

  await filters.click();
  await expect(credits).toHaveValue("");
  await expect(sheet.getByRole("combobox", { name: /Credits/ })).toHaveValue(
    "eq",
  );
  await sheet.getByRole("checkbox", { name: "Spring 2026" }).check();
  await sheet.getByRole("checkbox", { name: "Fall 2025" }).check();
  await sheet.getByRole("button", { name: "Apply filters" }).click();
  await expect(applied).toContainText("Spring 2026");
  await expect(applied).toContainText("Fall 2025");
  await expect(list).toHaveCount(6);
  await query.fill("no such class");
  await query.press("Enter");
  await main.getByRole("link", { name: "Clear", exact: true }).click();
  await expect(query).toHaveValue("");
  await expect(query).toBeFocused();
  await expect(applied).toHaveCount(0);
  await expect(list).toHaveCount(6);
});

test("a saved section can be kept after an offline unsubscribe attempt", async ({
  page,
  isMobile,
}) => {
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
  const [viewer] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
        "/_internal/catalog/sections/9902001/viewer",
    ),
    page.goto("/catalog/sections/9902001?subscribe=1"),
  ]);
  expect(viewer.status()).toBe(200);
  const manage = page.getByRole("dialog");
  if (isMobile) await enlargeText(page);
  await expectDialogFits(manage);
  await expect(manage).toHaveAccessibleName("Saved");
  await expect(manage).toHaveAccessibleDescription(
    "Cryptographic Engineering: Principles and Practice",
  );
  const remove = manage.getByRole("button", {
    name: "Unsave",
  });
  await remove.click();
  const confirm = page.getByRole("alertdialog");
  await expectDialogFits(confirm);
  const unsubscribe = confirm.getByRole("button", {
    name: "Unsave",
    exact: true,
  });
  await page.context().setOffline(true);
  try {
    await unsubscribe.click();
    await expect(confirm.getByRole("alert")).toContainText("Try again");
    await expect(unsubscribe).toBeEnabled();
    await expectDialogFits(confirm);
  } finally {
    await page.context().setOffline(false);
  }
  await confirm.getByRole("button", { name: "Keep saved" }).click();
  await expect(confirm).toBeHidden();
  await expect(remove).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(manage).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Manage role", exact: true }),
  ).toBeVisible();
});

test("adding a section to the schedule offers role management and shows the saved role", async ({
  page,
  isMobile,
}) => {
  const section = "/catalog/sections/9902001";
  const locale = isMobile ? "zh-cn" : "en-us";
  const title = isMobile
    ? "密码工程原理与实践"
    : "Cryptographic Engineering: Principles and Practice";
  const subscribe = isMobile ? "收藏班级" : "Save section";
  const favorited = isMobile ? "已收藏" : "Saved";
  const roleText = isMobile ? "助教" : "Teaching assistant";
  const manageRole = isMobile ? "管理班级身份" : "Manage role";
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const deleteMembership = `DELETE FROM "UserSectionSubscription" subscription
    USING "User" u, "Section" s
    WHERE subscription."userId" = u.id AND subscription."sectionId" = s.id
      AND u.email = $1 AND s."jwId" = 9902001`;
  try {
    await expect(
      await page.request.post("/api/account/preferences", { data: { locale } }),
    ).toBeOK();
    const {
      rows: [original],
    } = await db.query(
      `${deleteMembership}
       RETURNING subscription."userId", subscription."sectionId", subscription.kind, subscription."createdAt"`,
      [owner],
    );
    try {
      if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(isMobile ? `${section}?subscribe=1` : section);
      if (isMobile) await enlargeText(page);
      const dialog = page.getByRole("dialog");
      if (isMobile)
        await dialog
          .getByRole("button", { name: subscribe, exact: true })
          .click();
      else {
        await page
          .getByRole("button", { name: `Save ${title}`, exact: true })
          .click();
        await expect(dialog).toHaveCount(0);
      }

      const notifications = page.getByRole("region", { name: "Notifications" });
      const notificationTitle = notifications.getByText(
        isMobile
          ? `已收藏「${title}」并加入日程`
          : `Saved “${title}” to your schedule`,
        { exact: true },
      );
      await expect(notificationTitle).toBeVisible();
      expect(
        await notificationTitle.evaluate(
          (node) => node.scrollHeight <= node.clientHeight + 1,
        ),
      ).toBe(true);
      const notificationAction = notifications.getByRole("link", {
        name: manageRole,
      });
      await expect(
        notifications.getByText(
          isMobile
            ? "你是这门课的助教或旁听学生吗？"
            : "Teaching or auditing this class?",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(notificationAction).toHaveAttribute(
        "href",
        `${section}?subscribe=1`,
      );
      if (isMobile) {
        await notificationAction.tap();
      } else {
        await page
          .locator('[data-local-navigation] a[href$="?panel=info"]')
          .click();
        const info = page.getByRole("region", { name: "Section Information" });
        await info
          .locator("summary")
          .filter({ hasText: "Other Sections" })
          .click();
        await info.getByRole("link", { name: /Fall 2025 IS3003\.02/ }).click();
        await expect(page).toHaveURL("/catalog/sections/9902005");
        await expect(notificationAction).toHaveAttribute(
          "href",
          `${section}?subscribe=1`,
        );
        await page.keyboard.press("F6");
        await page.keyboard.press("Tab");
        await expect(notificationAction).toBeFocused();
        await page.keyboard.press("Enter");
      }
      await expect(page).toHaveURL(`${section}?subscribe=1`);
      await expect(dialog).toHaveAccessibleName(favorited);
      const teachingAssistant = dialog.getByRole("radio", { name: roleText });
      await teachingAssistant.click();
      await dialog
        .getByRole("button", { name: isMobile ? "保存" : "Save", exact: true })
        .click();
      await expect(dialog).toBeHidden();
      expect((await db.query(membership, [owner])).rows).toEqual([
        { kind: "teaching_assistant" },
      ]);
      const favorite = page.getByRole("button", {
        name: manageRole,
        exact: true,
      });
      await expect(favorite).toContainText(roleText);
      await favorite.click();
      await expect(teachingAssistant).toBeChecked();
      await page.keyboard.press("Escape");
      await expect(favorite).toBeVisible();
    } finally {
      if (original) {
        await db.query(
          `INSERT INTO "UserSectionSubscription" ("userId", "sectionId", kind, "createdAt")
           VALUES ($1, $2, $3, $4)
           ON CONFLICT ("userId", "sectionId") DO UPDATE
           SET kind = EXCLUDED.kind, "createdAt" = EXCLUDED."createdAt"`,
          [
            original.userId,
            original.sectionId,
            original.kind,
            original.createdAt,
          ],
        );
      } else {
        await db.query(deleteMembership, [owner]);
      }
    }
  } finally {
    await db.end();
  }
});

test("a long course name stays inside the subscription list and confirmation", async ({
  page,
  isMobile,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const name = "Astrophysics_$&_{name}_WednesdayEveningObservatoryPracticum";
  const course = 9901002;
  const rename = 'UPDATE "Course" SET "nameEn" = $1 WHERE "jwId" = $2';
  await db.connect();
  try {
    const {
      rows: [original],
    } = await db.query('SELECT "nameEn" FROM "Course" WHERE "jwId" = $1', [
      course,
    ]);
    await expect(
      await page.request.post("/api/account/preferences", {
        data: { locale: "en-us" },
      }),
    ).toBeOK();
    if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
    await db.query(rename, [name, course]);
    try {
      await page.goto("/workspace/subscriptions");
      const actions = page.getByRole("group", { name, exact: true });
      const remove = page.getByRole("button", {
        name: `Unsave ${name}`,
        exact: true,
      });
      await remove.click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toHaveAccessibleDescription(
        `Unsaving “${name}” removes its classes, exams and homework from your schedule. Your university enrollment stays the same.`,
      );
      expect(
        await dialog.evaluate((node) => {
          const root = document.documentElement;
          return (
            node.scrollWidth <= node.clientWidth &&
            root.scrollWidth <= root.clientWidth
          );
        }),
      ).toBe(true);
      if (isMobile) {
        await enlargeText(page);
        await expectDialogFits(dialog);
      }
      await dialog.getByRole("button", { name: "Keep saved" }).click();
      await expect(dialog).toBeHidden();
      await page.reload();
      await expect(remove).toBeVisible();
      if (isMobile) {
        await enlargeText(page);
        const card = page
          .locator("main [data-grouped-by=semester] li:visible")
          .filter({ has: actions });
        await expect
          .poll(() =>
            card.evaluate((node) => node.scrollWidth - node.clientWidth),
          )
          .toBe(0);
      }
    } finally {
      await db.query(rename, [original.nameEn, course]);
    }
  } finally {
    await db.end();
  }
});
