import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("search teachers, clear an empty result and open the matching section history", async ({
  page,
}, testInfo) => {
  const compact = testInfo.project.name === "mobile";
  await page.setViewportSize({ width: compact ? 320 : 1440, height: 900 });
  await page.goto("/catalog/teachers");
  const main = page.getByRole("main");
  const results = main.getByRole(compact ? "list" : "table", {
    name: "Teachers",
  });
  await expect(results).toBeVisible();
  const search = main.getByRole("searchbox");
  const apply = main.getByRole("button", { name: "Apply filters" });
  await search.fill("nonexistent-teacher-code");
  await apply.click();
  await expect(
    main
      .getByText("No teachers found", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    main.getByRole("button", { name: /Filter teachers/ }),
  ).toBeVisible();
  await main.getByRole("link", { name: /Clear: Search: nonexistent/ }).click();
  await expect(search).toHaveValue("");
  await expect(results).toBeVisible();

  await search.fill("T2401001");
  await search.press("Enter");
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("search") === "T2401001",
  );
  await expect(results.getByRole("link", { name: /Wang Wei/ })).toHaveCount(0);
  const history = results.getByRole("link", {
    name: /Lin Jingqiang.*Sections 2/,
  });
  await expect(history).toHaveAttribute("href", "/catalog/teachers/1/sections");
  await history.click();
  await expect(page).toHaveURL(/\/catalog\/teachers\/1\/sections$/);
  await expect(main).toContainText("Lin Jingqiang");
  await page.goBack();
  await expect(search).toHaveValue("T2401001");
  await results
    .getByRole("link", { name: /Lin Jingqiang \(林璟锵\)$/ })
    .click();
  await expect(page).toHaveURL(/\/catalog\/teachers\/1$/);
});

test("Young search keeps independent organization scopes and repeated categories", async ({
  page,
}) => {
  const path = "/catalog/young-events";
  const filters = new URLSearchParams({
    organizerId: "dev-scenario-young-organizer",
    organizationId: "other-school-unit",
    capacity: "10",
    capacityOp: "between",
    capacityMax: "17",
  });
  filters.append("category", "A,B");
  filters.append("category", "30%");
  await page.goto(`${path}?${filters}`);
  const main = page.getByRole("main");
  const search = main.getByRole("searchbox");
  await search.fill("第二课堂示例活动");
  await main.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("search") === "第二课堂示例活动",
  );
  const applied = new URL(page.url()).searchParams;
  expect(applied.getAll("category")).toEqual(["A,B", "30%"]);
  expect(applied.get("organizationId")).toBe("other-school-unit");
  expect(applied.get("organizerId")).toBe("dev-scenario-young-organizer");
  await main.getByRole("link", { name: /Clear: Capacity: Between/ }).click();
  await expect(page).toHaveURL((url) => !url.searchParams.has("capacity"));
  const remaining = new URL(page.url()).searchParams;
  expect(remaining.has("capacityOp")).toBe(false);
  expect(remaining.has("capacityMax")).toBe(false);
  expect(remaining.getAll("category")).toEqual(["A,B", "30%"]);
  await main.getByRole("link", { name: /Clear: Category:/ }).click();
  await expect(page).toHaveURL((url) => !url.searchParams.has("category"));
  await expect(
    main
      .getByText("No events found", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await main.getByRole("link", { name: /Clear: Organizing unit:/ }).click();
  await expect(page).toHaveURL(
    (url) => !url.searchParams.has("organizationId"),
  );
  await expect(
    main.getByRole("link", { name: /^第二课堂示例活动/ }),
  ).toBeVisible();
  await main.getByRole("link", { name: "Clear", exact: true }).click();
  await expect(page).toHaveURL(path);
  await expect(search).toHaveValue("");
  await expect(
    main.getByRole("link", { name: /Fixture activity series/ }),
  ).toBeVisible();
});

test("an administrator can inspect a filtered account and return to the same results", async ({
  page,
}, testInfo) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  await page.goto("/admin/users");
  const main = page.getByRole("main");
  const search = main.getByRole("searchbox");
  await search.fill("dev-user");
  await main.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("search") === "dev-user",
  );
  const results = main.getByRole(
    testInfo.project.name === "mobile" ? "list" : "table",
    { name: "User Management" },
  );
  await expect(results).toContainText("dev-user@debug.local");
  await expect(results).not.toContainText("dev-admin@debug.local");
  const manage = results.getByRole("button", { name: "Manage User" });
  await manage.focus();
  await manage.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Manage User" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(search).toHaveValue("dev-user");
  await main.getByRole("link", { name: "Clear", exact: true }).click();
  await expect(search).toHaveValue("");
  await expect(results).toContainText("dev-admin@debug.local");
});

test("Young module filters preserve old links and show full names on lists and calendars", async ({
  page,
}) => {
  const path = "/catalog/young-events";
  const params = new URLSearchParams({ search: "五育活动", module: "美" });
  await page.goto(`${path}?${params}`);
  const main = page.getByRole("main");
  await expect(
    main.getByRole("link", { name: "Clear: Module: 美育" }),
  ).toBeVisible();
  await main.getByRole("button", { name: /More filters/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("checkbox", { name: "美育" })).toBeChecked();
  await dialog.getByRole("checkbox", { name: "体育" }).click();
  await dialog.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams
        .getAll("module")
        .join(",")
        .split(",")
        .sort()
        .join(",") === "m,t",
  );
  await expect(
    main.getByRole("link", { name: /五育活动 · 吉他排练/ }),
  ).toBeVisible();
  await expect(
    main.getByRole("link", { name: /五育活动 · 冬季长跑/ }),
  ).toBeVisible();
  await expect(
    main.getByText("五育活动 · 志愿服务", { exact: true }),
  ).toHaveCount(0);

  params.set("date", "2026-12-16");
  for (const value of ["m", "美", "美育"]) {
    params.set("module", value);
    await page.goto(`${path}/calendar?${params}`);
    await expect(
      main.getByRole("link", { name: /美育.*吉他排练/ }),
    ).toBeVisible();
    await expect(
      main.getByRole("link", { name: /五育活动 · 冬季长跑/ }),
    ).toHaveCount(0);
  }
  await main.getByRole("link", { name: /美育.*吉他排练/ }).click();
  await expect(page).toHaveURL(/\/dev-young-module-m(?:\?|$)/);
  await expect(main.getByText("美育", { exact: true })).toBeVisible();
});
