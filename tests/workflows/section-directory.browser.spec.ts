import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("filter teaching sections by campus and open a course section", async ({
  page,
  request,
  isMobile,
}) => {
  const chinese = await request.get("/catalog/sections", {
    headers: { "Accept-Language": "zh-CN" },
  });
  await expect(chinese).toBeOK();
  expect(await chinese.text()).toContain("东校区");

  const response = await page.goto("/catalog/sections");
  expect(response?.status()).toBe(200);
  const main = page.getByRole("main");
  await expect(
    main.getByRole("heading", { name: "Sections", exact: true }),
  ).toBeVisible();
  if (isMobile) {
    const unreported = main.locator(
      'a[href="/catalog/sections/9902005"]:visible',
    );
    await expect(
      unreported.getByText("Credits unavailable", { exact: true }),
    ).toBeVisible();
  }
  const search = main.getByRole("searchbox");
  await search.fill("ASTRON1501");
  await main.getByRole("button", { name: "Filters", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("checkbox", { name: "Gaoxin Campus", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("checkbox", { name: "East Campus" }).click();
  await dialog.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("search") === "ASTRON1501" &&
      Boolean(url.searchParams.get("campusId")),
  );
  const section = main
    .locator('a[href="/catalog/sections/9902002"]:visible')
    .filter({ hasText: "Introduction to Astrophysics" });
  await expect(section).toHaveAccessibleName(/Introduction to Astrophysics/);
  await expect(section).toHaveAttribute("href", "/catalog/sections/9902002");
  if (isMobile) {
    await expect(section.getByText("2 credits", { exact: true })).toBeVisible();
  }
  await expect(
    main.getByText("ASTRON1501.01", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(main).not.toContainText("9902002");
  await expect(
    main.getByRole("link", { name: /Environmental Microbiology/ }),
  ).toHaveCount(0);
  await section.click();
  await expect(page).toHaveURL(/\/catalog\/sections\/9902002$/);
  await expect(main).toContainText("ASTRON1501.01");
  await expect(main).not.toContainText("9902002");

  await page.goto("/catalog/sections?search=campus%3AGaoxin");
  await expect(main).toContainText("Gaoxin Campus");
  await main
    .locator('a[href="/catalog/sections/9902003"]:visible')
    .filter({ hasText: "Environmental Microbiology" })
    .click();
  await expect(page).toHaveURL(/\/catalog\/sections\/9902003$/);
  await expect(main.getByText("Gaoxin Campus", { exact: true })).toBeVisible();
});

test("empty catalog results quote the exact query", async ({ page }) => {
  const query = "Lab $& {query} $$ $' 2026";
  for (const collection of ["courses", "sections"]) {
    await page.goto(
      `/catalog/${collection}?search=${encodeURIComponent(query)}`,
    );
    const main = page.getByRole("main");
    await expect(main.getByRole("searchbox")).toHaveValue(query);
    await expect(
      main
        .getByText(`for "${query}"`, { exact: true })
        .filter({ visible: true }),
    ).toBeVisible();
  }
});

test("catalog model icons identify the same destinations in cards and tables", async ({
  page,
}) => {
  const cases = [
    [
      "/catalog/sections?search=ASTRON1501",
      "/catalog/sections/9902002",
      "graduation-cap",
    ],
    [
      "/catalog/courses?search=ASTRON1501",
      "/catalog/courses/9901002",
      "book-open",
    ],
    ["/catalog/teachers?search=T2401001", "/catalog/teachers/1", "user-round"],
    ["/catalog/rooms", "/catalog/rooms/3A204", "map-pinned"],
    [
      "/catalog/young-events",
      "/catalog/young-events/dev-scenario-young-event",
      "ticket",
    ],
    [
      "/catalog/young-events/organizers",
      "/catalog/young-organizers/school%3Afixture-young-unit",
      "users",
    ],
  ];

  for (const [path, href, icon] of cases) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    const destination = page
      .getByRole("main")
      .locator(`a[href="${href}"]`)
      .filter({ visible: true })
      .first();
    await expect(destination).toHaveAccessibleName(/\S/);
    const symbol = destination.locator(`svg.lucide-${icon}`);
    await expect(symbol).toBeVisible();
    await expect(symbol).toHaveAttribute("aria-hidden", "true");
  }
});
