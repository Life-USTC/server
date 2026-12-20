import { expect, test } from "@playwright/test";

test("hovering offline keeps the current page usable and reconnect restores navigation", async ({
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
  await page.clock.install();
  await page.goto("/workspace/homeworks");
  await expect(
    page.getByRole("button", { name: "Add homework" }),
  ).toBeEnabled();
  const home = page
    .getByRole("navigation", { name: "Primary navigation" })
    .getByRole("link", { name: "Home", exact: true });
  await expect(home).toHaveAttribute("href", "/");

  const errors: string[] = [];
  const downloads: string[] = [];
  const dataRequests: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.resourceType() === "script" && path.includes("/nodes/")) {
      downloads.push(path);
    }
    if (path.endsWith("/__data.json")) dataRequests.push(path);
  });

  await page.context().setOffline(true);
  try {
    await home.hover();
    await page.clock.runFor(400);
    await page
      .getByRole("heading", { name: "Homework", exact: true })
      .first()
      .hover();
    await expect(page).toHaveURL("/workspace/homeworks");
    expect(downloads).toEqual([]);
    expect(dataRequests).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await page.context().setOffline(false);
  }

  // The desktop rail and the mobile drawer each have a second link to Home.
  if (isMobile)
    await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("link", { name: /^Life@USTC/ }).hover();
  await expect.poll(() => downloads.length).toBeGreaterThan(0);
  expect(dataRequests).toEqual([]);
  if (isMobile) await page.keyboard.press("Escape");
  await home.press("Enter");
  await expect(page).toHaveURL("/");
  expect(errors).toEqual([]);
});
