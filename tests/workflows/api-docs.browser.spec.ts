import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("API reference follows Back and Forward and keeps the current endpoint visible", async ({
  page,
  isMobile,
}) => {
  await page.goto("/api/docs");
  const reference = page.locator("#api-reference");
  await expect(reference).toContainText("catalog.section");
  await expect(reference).toBeInViewport();

  const browse = page.getByRole("button", { name: "Browse API endpoints" });
  if (isMobile) {
    await browse.click();
    await page.keyboard.press("Escape");
    await expect(browse).toBeFocused();
    await browse.click();
  }
  const endpoint = page.getByRole("link", { name: /Get OpenAPI document/ });
  await endpoint.press("Enter");
  await expect(page).toHaveURL(
    /\/api\/docs\/tag\/open-api\/GET\/api\/openapi$/,
  );
  await expect(reference).toContainText("GET /api/openapi");
  await expect(
    reference.getByRole("button", { name: /Test Request/i }),
  ).toBeInViewport({ ratio: 0.9 });
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const jsonHelp = page.getByRole("link", { name: "Endpoint JSON" });
  await expect(jsonHelp).toHaveAttribute("href", "/api?help=%2Fapi%2Fopenapi");
  await expect(jsonHelp).toBeInViewport();
  await page.goBack();
  await expect(jsonHelp).toHaveCount(0);
  await expect(page).toHaveURL(/\/api\/docs\/tag\/catalog-section$/);
  await expect(reference).toContainText("catalog.section");
  await expect(page).toHaveTitle(/catalog\.section/);
  await page.goForward();
  await expect(reference).toContainText("GET /api/openapi");
  await expect(page).toHaveTitle(/GET \/api\/openapi/);
  if (isMobile) await browse.click();
  await expect(endpoint).toHaveAttribute("aria-current", "page");
  await expect(endpoint).toBeInViewport({ ratio: 0.9 });
});

test("retrying the API schema restores a searchable route list without refetching on input", async ({
  page,
  context,
  isMobile,
}) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setBlockedURLs", { urls: ["*/api/openapi"] });
  await page.goto("/api/docs/tag/catalog-section");
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible();
  await expect(page.locator("#api-reference")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: /Get OpenAPI document/ }),
  ).toHaveCount(0);
  await cdp.detach();

  const requests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/openapi")
      requests.push(request.url());
  });
  await retry.click();
  const reference = page.locator("#api-reference");
  await expect(reference).toContainText("catalog.section");
  if (isMobile)
    await page.getByRole("button", { name: "Browse API endpoints" }).click();
  const filter = page.getByRole("searchbox", { name: "Filter API endpoints" });
  const room = page.getByRole("link", {
    name: /Look up a room's highlighted map/,
  });
  await filter.fill("not-a-route");
  await expect(page.getByText("No matching endpoints")).toBeVisible();
  await expect(room).toHaveCount(0);
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(filter).toBeFocused();
  await expect(room).toHaveCount(1);
  await filter.fill("GET rooms {code}");
  await expect(room).toBeInViewport();
  await expect(
    page.getByRole("link", { name: /Get OpenAPI document/ }),
  ).toHaveCount(0);
  await expect(filter).toBeFocused();
  await expect(page).toHaveURL(/\/api\/docs\/tag\/catalog-section$/);
  await expect(reference).toContainText("catalog.section");
  await room.press("Enter");
  await expect(reference).toContainText("GET /api/catalog/rooms/{code}/map");
  await expect(page).toHaveURL(
    /\/catalog-rooms\/GET\/api\/catalog\/rooms\/%7Bcode%7D\/map$/,
  );
  expect(requests).toHaveLength(1);
});

test("the retired demo image directs readers to the room code lookup", async ({
  page,
}) => {
  const schema = page.waitForResponse("**/api/openapi");
  await page.goto(
    "/api/docs/tag/catalog-rooms/GET/api/catalog/rooms/images/%7Bname%7D.svg",
  );
  const response = await schema;
  expect(response.ok()).toBe(true);
  const { paths } = await response.json();
  expect(paths["/api/catalog/rooms/images/{name}.svg"].get).toMatchObject({
    operationId: "get-api-catalog-rooms-images-name.svg",
    deprecated: true,
    parameters: [{ name: "name", in: "path", required: true }],
  });

  const reference = page.locator("#api-reference");
  const lookup = reference.getByRole("link", {
    name: "Room map lookup",
    exact: true,
  });
  await expect(lookup).toBeVisible();
  const tester = reference.getByRole("button", { name: /Test Request/i });
  await expect(tester).toHaveCount(0);
  await lookup.press("Enter");
  await expect(page).toHaveURL(
    "/api/docs/tag/catalog-rooms/GET/api/catalog/rooms/%7Bcode%7D/map",
  );
  await expect(
    reference.getByRole("heading", {
      name: "GET /api/catalog/rooms/{code}/map",
      exact: true,
    }),
  ).toBeVisible();
  await expect(tester).toBeVisible();

  await page.goto("/api/docs/tag/catalog-rooms");
  await expect(reference).toContainText("/api/catalog/rooms/{code}/map");
  await expect(reference).not.toContainText(
    "/api/catalog/rooms/images/{name}.svg",
  );
});

test("the deprecated Young event lookup remains testable while it is available", async ({
  page,
}) => {
  await page.goto(
    "/api/docs/tag/catalog-young-events/GET/api/catalog/young-events/%7ByoungId%7D",
  );
  const reference = page.locator("#api-reference");
  await expect(
    reference.getByRole("heading", {
      name: "GET /api/catalog/young-events/{youngId}",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    reference.getByRole("button", { name: /Test Request/i }),
  ).toBeVisible();
});

test("the room map has separate controls for a shareable link and Markdown", async ({
  context,
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 390, height: 844 });
  const path =
    "/api/docs/tag/catalog-rooms/GET/api/catalog/rooms/%7Bcode%7D/map";
  await page.goto(path);
  const { origin } = new URL(page.url());
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin,
  });
  const reference = page.locator("#api-reference");
  const link = reference.getByRole("button", {
    name: "Copy link",
    exact: true,
  });
  const markdown = reference.getByRole("button", { name: "Copy as Markdown" });
  await link.focus();
  await expect(link).toBeInViewport({ ratio: 1 });
  await expect(markdown).toBeVisible();
  const linkBox = await link.boundingBox();
  const markdownBox = await markdown.boundingBox();
  if (!linkBox || !markdownBox)
    throw new Error("Missing API reference copy controls");
  expect(linkBox.x + linkBox.width).toBeLessThanOrEqual(markdownBox.x);

  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  const notices = page.getByRole("region", {
    name: "Notifications",
    exact: true,
  });
  await link.press("Enter");
  await expect(notices.getByText("Copied to clipboard")).toBeVisible();
  await expect(link).toBeFocused();
  await expect.poll(clipboard).toContain(page.url());
  const copied = new URL(await clipboard());
  expect(copied.origin).toBe(origin);
  await markdown.press("Enter");
  await expect(notices.getByText("Markdown copied")).toBeVisible();
  await expect(notices).not.toContainText("Copied to clipboard");
  await expect(markdown).toBeFocused();
  await expect(reference.getByText("Copied", { exact: true })).toHaveCount(0);
  await expect.poll(clipboard).toContain("# Look up a room's highlighted map");

  const endpoint = reference.getByRole("button", { name: "Copy endpoint URL" });
  await endpoint.press("Enter");
  await expect(notices.getByText("Endpoint URL copied")).toBeVisible();
  await expect(notices).not.toContainText("Markdown copied");
  await expect(endpoint).toBeFocused();
  await expect(reference.getByText("Copied", { exact: true })).toHaveCount(0);
  await expect.poll(clipboard).toBe("/api/catalog/rooms/{code}/map");

  const tab = await context.newPage();
  await tab.goto(copied.href);
  await expect(
    tab.getByRole("heading", {
      name: "GET /api/catalog/rooms/{code}/map",
      exact: true,
    }),
  ).toBeVisible();
});

test("semester examples include nested fields and the request tester loads real terms", async ({
  page,
}) => {
  const path = "/api/catalog/semesters";
  const requests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === path)
      requests.push(request.method());
  });

  await page.goto(`/api/docs/tag/catalog-semesters/GET${path}`);
  const reference = page.locator("#api-reference");
  const tester = reference.getByRole("button", { name: /Test Request/i });
  await expect(tester).toBeInViewport({ ratio: 0.9 });
  await expect(reference).toContainText('"startDate"');
  await expect(reference).toContainText('"endDate"');

  await tester.click();
  const send = reference.getByRole("button", { name: /Send get request/i });
  await expect(send).toBeVisible();
  expect(requests).toEqual([]);
  await send.click();
  await expect(reference.getByRole("link", { name: "200 OK" })).toBeVisible();
  await expect(reference).toContainText("2026年春季学期");
  expect(requests).toEqual(["GET"]);
});

test.describe("Chinese API reference", () => {
  test.use({ locale: "zh-CN" });

  test("copy failures and retries replace the previous notice in Chinese", async ({
    page,
    context,
  }) => {
    await page.goto(
      "/api/docs/tag/catalog-semesters/GET/api/catalog/semesters",
    );
    const origin = new URL(page.url()).origin;
    const cdp = await context.newCDPSession(page);
    const { targetInfo } = await cdp.send("Target.getTargetInfo");
    await cdp.send("Browser.setPermission", {
      browserContextId: targetInfo.browserContextId,
      origin,
      permission: { name: "clipboard-write", allowWithoutSanitization: false },
      setting: "denied",
    });
    const button = page.getByRole("button", { name: "复制链接", exact: true });
    await button.press("Enter");
    const notices = page.getByRole("region", {
      name: "Notifications",
      exact: true,
    });
    await expect(
      notices.getByText("复制失败，请检查剪贴板权限。"),
    ).toBeVisible();
    await expect(notices).not.toContainText("已复制");
    await page.getByRole("button", { name: "复制为 Markdown" }).press("Enter");
    await expect(notices.getByText("无法复制 Markdown")).toBeVisible();
    await expect(notices).not.toContainText("请检查剪贴板权限");
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin,
    });
    await button.press("Enter");
    await expect(notices.getByText("已复制到剪贴板")).toBeVisible();
    await expect(notices).not.toContainText(/复制失败|无法复制/);
    await expect(button).toBeFocused();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      page.url(),
    );
  });

  test("a shared operation fragment opens the matching endpoint in the group", async ({
    page,
    isMobile,
  }) => {
    const path = "/api/catalog/sections/{jwId}/schedules";
    await page.goto(
      `/api/docs/tag/catalog-section#tag/catalogsection/GET${path}`,
    );
    const reference = page.locator("#api-reference");
    await expect(
      reference.getByRole("heading", { name: `GET ${path}`, exact: true }),
    ).toBeVisible();
    await expect(page).toHaveTitle(`GET ${path} · API 文档 - Life@USTC`);
    await expect(
      reference.getByRole("button", { name: "身份验证", exact: true }),
    ).toBeVisible();
    if (isMobile)
      await page.getByRole("button", { name: "浏览 API 接口" }).click();
    const navigation = page.getByRole("navigation", { name: "API 导航" });
    await expect(navigation.locator('a[aria-current="page"]')).toHaveAttribute(
      "href",
      "/api/docs/tag/catalog-section/GET/api/catalog/sections/%7BjwId%7D/schedules",
    );
  });
});
