import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "en-US" });

test("global search opens the newest active exact section code before partial matches", async ({
  page,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const marker = crypto.randomUUID().slice(0, 7);
  const courseCode = `EE${marker.toUpperCase()}`;
  const courseName = `Electrical Systems Seminar ${marker}`;
  const code = `${courseCode}.01`;
  const jwId = Number.parseInt(marker, 16) + 100_000_000;
  const retired = jwId + 1;
  const prefixIds = Array.from({ length: 6 }, (_, index) => jwId + 2 + index);
  const older = jwId + 8;
  const exact = jwId + 9;
  let courseId: number | undefined;
  await db.connect();
  try {
    const course = await db.query(
      'INSERT INTO "Course" ("jwId", code, "nameCn", "nameEn") VALUES ($1, $2, $3, $4) RETURNING id',
      [jwId, courseCode, "电气设备研讨", courseName],
    );
    courseId = course.rows[0].id;
    await db.query(
      `INSERT INTO "Section" ("courseId", "jwId", code, "semesterId", "retiredAt")
       SELECT $1, "jwId", code, "semesterId",
              CASE WHEN "jwId" = $2 THEN TIMESTAMP '2026-05-12' END
       FROM unnest($3::int[], $4::text[], $5::int[]) AS section("jwId", code, "semesterId")`,
      [
        courseId,
        retired,
        [retired, ...prefixIds, older, exact],
        [code, ...prefixIds.map(() => `IN${code}`), code, code],
        [1, ...prefixIds.map(() => 1), 2, 1],
      ],
    );

    const query = code.toLowerCase();
    for (const [limit, ids] of [
      [5, [exact, ...prefixIds.slice(0, 4)]],
      [20, [exact, ...prefixIds, older]],
    ] as const) {
      const result = await request.get("/api/search", {
        params: { q: query, scope: "catalog", locale: "en-us", limit },
      });
      await expect(result).toBeOK();
      const { groups } = await result.json();
      const sections = groups.find(
        (group: { type: string }) => group.type === "sections",
      );
      expect(sections.items.map((item: { href: string }) => item.href)).toEqual(
        ids.map((id) => `/catalog/sections/${id}`),
      );
    }
    const byName = await request.get("/api/search", {
      params: { q: courseName, scope: "catalog", locale: "en-us", limit: 5 },
    });
    await expect(byName).toBeOK();
    const byNameData = await byName.json();
    const sectionGroup = byNameData.groups.find(
      (group: { type: string }) => group.type === "sections",
    );
    expect(
      sectionGroup.items.map((item: { href: string }) => item.href),
    ).toEqual(prefixIds.slice(0, 5).map((id) => `/catalog/sections/${id}`));

    await page.goto("/catalog/courses");
    await page.getByRole("button", { name: "Open search" }).click();
    const dialog = page.getByRole("dialog");
    const field = dialog.getByRole("combobox", { name: "Search" });
    const options = dialog
      .getByRole("group", { name: "Sections" })
      .getByRole("option");
    await field.fill(query);
    await expect(options).toHaveCount(5);
    await expect(
      options.first().getByText(code, { exact: true }),
    ).toBeVisible();
    await field.press("ArrowDown");
    await expect(options.first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`/catalog/sections/${exact}`);
  } finally {
    try {
      if (courseId !== undefined) {
        await db.query('DELETE FROM "Section" WHERE "courseId" = $1', [
          courseId,
        ]);
        await db.query('DELETE FROM "Course" WHERE id = $1', [courseId]);
      }
    } finally {
      await db.end();
    }
  }
});

test("search keeps the query offline and replaces results without reloading the page", async ({
  page,
  context,
}) => {
  await page.goto("/search?q=密码");
  const main = page.getByRole("main");
  const input = main.getByRole("combobox", { name: "Search" });
  const options = main.getByRole("option");
  const failure = main.getByRole("alert");
  await expect(options.first()).toBeVisible();
  await expect(input).toHaveValue("密码");
  await expect(input).toBeInViewport({ ratio: 1 });
  await expect(options.first()).toBeInViewport({ ratio: 1 });

  await context.setOffline(true);
  try {
    await input.fill("代数");
    await expect(failure).toHaveText("Couldn’t load search results.");
    await expect(main.getByText("No results found")).toHaveCount(0);
    await expect(options).toHaveCount(0);
    await expect(input).toHaveValue("代数");
    await expect(input).toHaveAttribute("aria-expanded", "false");
    expect(new URL(page.url()).searchParams.get("q")).toBe("代数");
  } finally {
    await context.setOffline(false);
  }

  await main.getByRole("button", { name: "Try again" }).click();
  await expect(input).toBeFocused();
  await expect(options.first()).toContainText("MATH2001");
  await expect(failure).toHaveCount(0);
  await input.press("ArrowDown");
  await expect(options.first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/catalog\/sections\/9902004$/);
  await page.goBack();
  await expect(input).toHaveValue("代数");

  await input.fill("orbital geometry");
  await expect(main.getByText("No results found")).toBeVisible();
  await expect(failure).toHaveCount(0);
  await main.getByRole("button", { name: "Clear search" }).click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("");
  await expect(page).toHaveURL("/search");
  await main.getByRole("button", { name: "IS3003" }).click();
  await expect(
    main.getByRole("group", { name: "Sections" }).getByRole("option").first(),
  ).toContainText("IS3003");
  await expect(page).toHaveURL("/search?q=IS3003");
});

test("search examples and clear stay within the current dialog", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize(
    isMobile ? { width: 320, height: 680 } : { width: 768, height: 960 },
  );
  if (!isMobile) {
    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: { email: "dev-user@debug.local", password: "dev-debug-password" },
      }),
    ).toBeOK();
  }
  await page.goto("/catalog/courses");
  if (isMobile) {
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
  } else {
    await expect(
      page.getByRole("button", { name: "Profile menu" }),
    ).toBeVisible();
  }
  const trigger = page.getByRole("button", { name: "Open search" });
  await trigger.click();
  const panel = page.getByRole("dialog");
  const field = panel.getByRole("combobox", { name: "Search" });
  await expect(field).toBeFocused();
  const viewAll = panel.getByRole("button", {
    name: "View all search results",
  });
  await expect(viewAll).toBeInViewport({ ratio: 1 });
  await expect(
    viewAll.getByText(isMobile ? "View all" : "View all search results", {
      exact: true,
    }),
  ).toBeVisible();
  expect(
    await viewAll.evaluate(
      (button) => button.scrollWidth <= button.clientWidth + 1,
    ),
  ).toBe(true);
  if (isMobile) {
    await page.setViewportSize({ width: 320, height: 300 });
    await expect(viewAll).toBeInViewport({ ratio: 1 });
    await expect(field).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 320, height: 680 });
  } else {
    await expect(field).toHaveAccessibleDescription(
      "Includes your homework and todos.",
    );
  }
  const example = panel.getByRole("button", { name: "IS3003" });
  await expect(example).toBeVisible();
  await example.click();
  await expect(field).toHaveValue("IS3003");
  await expect(field).toBeFocused();
  await expect(panel.getByRole("option").first()).toContainText("IS3003");
  await expect(page).toHaveURL("/catalog/courses");

  await field.fill("orbital geometry");
  await panel.getByRole("button", { name: "Clear search" }).click();
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
  await expect(example).toBeVisible();
  await panel.getByRole("button", { name: "VPN" }).click();
  await expect(
    panel.getByRole("group", { name: "Links" }).getByRole("option").first(),
  ).toContainText("VPN");
  await viewAll.click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL("/search?q=VPN");
  const main = page.getByRole("main");
  await expect(main.getByRole("combobox")).toHaveValue("VPN");
  await expect(main.getByRole("option").first()).toContainText("VPN");
});

test("the search dialog recovers in landscape and opens the full results", async ({
  page,
  context,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 568, height: 280 });
  const ready = page.waitForResponse("**/_internal/shell-bootstrap");
  await page.goto("/catalog/sections");
  await ready;
  if (isMobile) {
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
  }
  const trigger = page.getByRole("button", { name: "Open search" });
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox");
  await context.setOffline(true);
  try {
    await trigger.click();
    await expect(input).toBeFocused();
    await input.fill("密码");
    await expect(dialog.getByRole("alert")).toHaveText(
      "Couldn’t load search results.",
    );
    await expect(dialog.getByText("No results found")).toHaveCount(0);
    await expect(input).toHaveValue("密码");
  } finally {
    await context.setOffline(false);
  }
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(input).toBeFocused();
  const first = dialog.getByRole("option").first();
  await expect(first).toContainText("IS3003");

  // A short viewport scrolls to reach this example. Starting a new search
  // must not carry that scroll position over to the results.
  await input.clear();
  await dialog.getByRole("button", { name: "IS3003", exact: true }).click();
  await expect(first).toContainText("IS3003");
  await expect(dialog.getByText("Sections", { exact: true })).toBeInViewport();
  await input.fill("密码");
  await expect(first).toContainText("IS3003");
  const viewAll = dialog.getByRole("button", {
    name: "View all search results",
  });
  await expect(viewAll).toBeInViewport({ ratio: 1 });
  await expect(
    dialog.getByRole("button", { name: "Close", exact: true }),
  ).toBeInViewport({ ratio: 1 });
  await viewAll.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("main").getByRole("combobox")).toHaveValue(
    "密码",
  );
  await expect(
    page.getByRole("main").getByRole("option").first(),
  ).toContainText("IS3003");
});

test("notice search resets filters without leaving notices", async ({
  page,
}) => {
  await page.goto("/news?type=notice");
  await expect(page).toHaveURL("/notices");
  const main = page.getByRole("main");
  const search = main.getByRole("searchbox", { name: "Search", exact: true });
  await search.fill("2027 保研");
  await expect(
    main.getByRole("heading", { name: "Notices", exact: true }),
  ).toBeVisible();
  const more = main.getByRole("button", { name: "More filters" });
  const sheet = page.getByRole("dialog");
  await more.click();
  const fold = sheet.getByRole("checkbox", {
    name: "Group reprints of the same article",
  });
  await fold.click();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL("/notices");
  await expect(search).toHaveValue("2027 保研");
  await more.click();
  await expect(fold).toBeChecked();
  await sheet.getByRole("button", { name: "Apply filters" }).click();
  await expect(
    main.getByText("Also searched for 推荐免试 · 推免"),
  ).toBeVisible();
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
    query: "2027 保研",
    fold: "1",
  });
  await expect(
    main.getByRole("link", { name: "Search news", exact: true }),
  ).toHaveAttribute("href", "/news?query=2027+%E4%BF%9D%E7%A0%94&fold=1");
  await main.getByRole("button", { name: "Reset" }).click();
  await expect(page).toHaveURL("/notices");
  await expect(search).toHaveValue("");
  await expect(
    main.getByRole("heading", { name: "Notices", exact: true }),
  ).toBeVisible();
});

test("activity search shows expanded terms, finds a venue and recovers from no matches", async ({
  page,
}) => {
  await page.goto("/catalog/young-events");
  const main = page.getByRole("main");
  const search = main.getByRole("searchbox", {
    name: "Name, place or organizing unit",
  });
  await search.fill("义工");
  await search.press("Enter");
  await expect(
    main.getByText("Also searched for 志愿者 · 志愿服务"),
  ).toBeVisible();
  await expect(
    main.getByRole("link", { name: /^五育活动 · 志愿服务/ }),
  ).toBeVisible();
  await search.fill("摄影 图书馆");
  await main.getByRole("button", { name: "Apply filters" }).click();
  await expect(
    main.getByRole("link", { name: /^社团周末活动 · 校园摄影/ }),
  ).toBeVisible();
  await search.fill("摄影 潜水执照");
  await search.press("Enter");
  await expect(
    main
      .getByText("No events found", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await main.getByRole("link", { name: "Clear", exact: true }).click();
  await expect(search).toHaveValue("");
});

test("campus shortcuts work even with no indexed matches", async ({ page }) => {
  for (const [query, href] of [
    ["东区到西区", "/catalog/bus?from=1&to=2"],
    ["空教室", "/campus/map"],
    ["课表", "/workspace/calendar"],
    ["作业", "/workspace/homeworks"],
  ]) {
    await page.goto("/search?q=" + encodeURIComponent(query));
    const link = page.locator(`main a[href="${href}"]`).first();
    await expect(link).toBeVisible();
    await link.focus();
    await expect(link).toBeFocused();
  }
});
