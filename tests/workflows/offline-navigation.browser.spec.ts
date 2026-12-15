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
  const home = isMobile
    ? page
        .getByRole("navigation", { name: "Primary navigation" })
        .getByRole("link", { name: "Workspace", exact: true })
    : page
        .getByRole("navigation", { name: "Workspace", exact: true })
        .getByRole("link", { name: "Overview", exact: true });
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

  // The header and primary navigation both link home. A fresh anchor
  // exercises hover separately from keyboard activation of the first link.
  await page.getByRole("link", { name: /^Life@USTC/ }).hover();
  await expect.poll(() => downloads.length).toBeGreaterThan(0);
  expect(dataRequests).toEqual([]);
  await home.press("Enter");
  await expect(page).toHaveURL("/");
  expect(errors).toEqual([]);
});
